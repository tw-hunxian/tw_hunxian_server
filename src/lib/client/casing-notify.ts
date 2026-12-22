import 'server-only'
import { and, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoutique,
  mhCasingOrder,
  mhOrder,
  mhPointsLog,
  mhPrizeBag,
  mhUser,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { CasingError } from '@/lib/client/casing'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'
import {
  addUserExhibitionLightupRecords,
  publishLimitedNotifySideEffects,
  saveUserDayExpenditure,
  userStatistics,
} from '@/lib/client/limited-side-effects'
import { drawWithoutStock, pickByProbability } from '@/lib/client/lottery-rand'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const SOURCE_CASING = 6 // PrizeBagModel::SOURCE_CASING
const FROM_CASING_ID = 6 // OrderModel::FROM_CASING_ID
const GOODS_TYPE_BOX = 4
const ACTION_STATUS_NORMAL = 0
const ACTION_STATUS_UNBOX = 5 // PrizeBagModel::ACTION_STATUS_UNBOX 嵌套箱未拆
const ACTION_STATUS_GOODSBOX = 7
const ATTR_TYPE_GOODS = 1
const ATTR_TYPE_BOX = 2
const IS_UNBOX_NO = 0
const IS_UNBOX_YES = 1
const POINTS_TYPE_ADD = 1
const BUY_CASING_POINTS_REWARD = 4 // PointsLogModel::BUY_CASING_POINTS_REWARD
const LEVEL_LAST_SORT_NUM_CACHE_TTL = 2592000
const BOUTIQUE_KEY_CASING = 'casing'
const HIGH_LEVEL_NAMES = ['超神款', '歐皇款'] // 对齐 PrizeRecordService 默认高级赏名

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type DrawnChild = {
  prize_id: number
  casing_box_prize_id: number
  attr_type: number
  attr_value: number
  goods_id: number
  level: number
  probability: number
  price: number
  cost_price: number
  recovery_price: number
  goods_type: number
}

type PrizeGroup = {
  prize_id: number
  attr_type: number
  probability: number
  child_list: DrawnChild[]
}

async function generateNumber(casingId: number, num: number): Promise<number> {
  const redis = getRedis()
  const cacheKey = buildRedisKey(`casing:number:${casingId}`)
  let number = Number((await redis.get(cacheKey)) ?? NaN)
  if (!Number.isFinite(number)) {
    const [row] = await db
      .select({ sortNum: mhCasingOrder.sortNum })
      .from(mhCasingOrder)
      .where(eq(mhCasingOrder.casingId, casingId))
      .orderBy(desc(mhCasingOrder.sortNum))
      .limit(1)
    number = Number(row?.sortNum ?? 0)
    await redis.set(cacheKey, String(number))
  }
  await redis.incrby(cacheKey, num)
  return number
}

async function updateLevelSortNum(casingId: number, level: number, currentSortNum: number) {
  const redis = getRedis()
  const key = buildRedisKey(`casing:level:last_sort_num:${level}:${casingId}`)
  await redis.set(key, String(currentSortNum), 'EX', LEVEL_LAST_SORT_NUM_CACHE_TTL)
}

async function getCasingLevelName(level: number): Promise<string> {
  const [row] = await db
    .select({ levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(and(
      eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_CASING),
      eq(mhBoutique.levelKey, level),
    ))
    .limit(1)
  return row?.levelName ?? ''
}

async function publishHighLevelPrize(args: {
  uid: number
  nickname: string
  goodsImage: string
  levelName: string
  levelKey: number
  goodsName: string
}) {
  if (!HIGH_LEVEL_NAMES.includes(args.levelName)) return
  const redis = getRedis()
  await redis.publish(buildRedisKey('asyncHelper'), JSON.stringify({
    route: 'Asyn\\RecordHighLevelPrizeAsyn',
    params: {
      uid: args.uid,
      nickname: args.nickname,
      goods_image: args.goodsImage,
      level_name: args.levelName,
      level_key: args.levelKey,
      source_type: 'casing',
      goods_name: args.goodsName,
    },
  }))
}

// 对齐 CasingPrizeModel::getCasingGoodsList
async function loadCasingGoodsList(casingId: number, tx: Tx) {
  const rows = await tx.execute(sql`
    SELECT p.casing_prize_id, p.attr_type, p.attr_value, p.attr_value AS goods_id,
           p.level, p.level AS box_level, p.probability,
           g.name, g.cover_pic, g.price, g.cost_price, g.recovery_price, g.goods_type, g.is_presale,
           0 AS box_probability, 0 AS casing_box_prize_id
    FROM mh_casing_prize AS p
    LEFT JOIN mh_goods AS g ON g.goods_id = p.attr_value
    WHERE p.casing_id = ${casingId} AND p.attr_type = ${ATTR_TYPE_GOODS} AND p.status = 0
    UNION ALL
    SELECT p.casing_prize_id, p.attr_type, p.attr_value, bp.goods_id,
           p.level, bp.level AS box_level, p.probability,
           b.name, b.cover_pic, g.price, g.cost_price, g.recovery_price, g.goods_type, g.is_presale,
           bp.probability AS box_probability, bp.casing_box_prize_id
    FROM mh_casing_prize AS p
    LEFT JOIN mh_casing_box AS b ON b.casing_box_id = p.attr_value
    LEFT JOIN mh_casing_box_prize AS bp ON bp.casing_box_id = b.casing_box_id
    LEFT JOIN mh_goods AS g ON g.goods_id = bp.goods_id
    WHERE p.casing_id = ${casingId} AND p.attr_type = ${ATTR_TYPE_BOX} AND p.status = 0 AND b.status = 0
  `)

  return rows.rows as Array<{
    casing_prize_id: number
    attr_type: number
    attr_value: number
    goods_id: number | null
    level: number
    box_level: number | null
    probability: number
    name: string | null
    cover_pic: string | null
    price: number | null
    cost_price: number | null
    recovery_price: number | null
    goods_type: number | null
    is_presale: number | null
    box_probability: number | null
    casing_box_prize_id: number | null
  }>
}

function buildPrizeData(prizeList: Awaited<ReturnType<typeof loadCasingGoodsList>>): PrizeGroup[] {
  const prizeData: Record<number, PrizeGroup> = {}
  for (const val of prizeList) {
    const casingPrizeId = Number(val.casing_prize_id)
    const attrType = Number(val.attr_type)
    // 商品用外层 probability；嵌套箱内层用 box_probability
    const childProbability = attrType === ATTR_TYPE_GOODS
      ? Number(val.probability)
      : Number(val.box_probability ?? 0)
    const child: DrawnChild = {
      prize_id: casingPrizeId,
      casing_box_prize_id: Number(val.casing_box_prize_id ?? 0),
      attr_type: attrType,
      attr_value: Number(val.attr_value),
      goods_id: Number(val.goods_id ?? 0),
      level: Number(val.level),
      probability: childProbability,
      price: Number(val.price ?? 0),
      cost_price: Number(val.cost_price ?? 0),
      recovery_price: Number(val.recovery_price ?? 0),
      goods_type: Number(val.goods_type ?? 0),
    }
    if (prizeData[casingPrizeId]) {
      prizeData[casingPrizeId]!.child_list.push(child)
    }
    else {
      prizeData[casingPrizeId] = {
        prize_id: casingPrizeId,
        attr_type: attrType,
        probability: Number(val.probability),
        child_list: [child],
      }
    }
  }
  return Object.values(prizeData)
}

// 对齐 CasingNotification::prizeLoop：先抽外层，嵌套箱再抽 child_list
function prizeLoop(num: number, prizeData: PrizeGroup[]): DrawnChild[] {
  if (prizeData.length === 0 || num <= 0) return []
  const result: DrawnChild[] = []
  for (let i = 0; i < num; i++) {
    const outer = drawWithoutStock(prizeData, 1)[0]
    if (!outer) break
    if (outer.attr_type === ATTR_TYPE_BOX) {
      const idx = pickByProbability(outer.child_list.map(c => c.probability))
      if (idx < 0) break
      result.push(outer.child_list[idx]!)
    }
    else {
      result.push(outer.child_list[0]!)
    }
  }
  return result
}

async function drawCasingPrizes(
  prizeData: PrizeGroup[],
  num: number,
  user: {
    code: string
    nickname: string
    avatar: string
    vipLevel: number
    userIdentity: number
    totalRecharge: number
  },
): Promise<DrawnChild[]> {
  const threeParty = Number(await getConfigValue('three_party_notarization', '0'))
  if (threeParty <= 0) {
    const drawn = prizeLoop(num, prizeData)
    if (drawn.length !== num) throw new CasingError('抽獎失敗，請稍後重試')
    return drawn
  }

  // 对齐 CasingNotification 三方公证：/api/v1/hzh
  const res = await fetch('https://lemon-tw.mystixo.com/api/v1/hzh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user: {
        code: user.code,
        nickname: user.nickname,
        avatar: user.avatar,
        vip_level: user.vipLevel,
        user_identity: user.userIdentity,
        total_recharge: user.totalRecharge,
        day_profit: 0,
        total_profit: 0,
      },
      num,
      prize_data: prizeData,
    }),
  })
  if (!res.ok) throw new CasingError('三方請求失敗')
  const json = await res.json() as unknown
  const arr = Array.isArray(json)
    ? json
    : (json && typeof json === 'object' && Array.isArray((json as { data?: unknown }).data)
        ? (json as { data: unknown[] }).data
        : null)
  if (!arr || arr.length !== num) throw new CasingError('三方請求失敗')
  return arr.map((item) => {
    const p = item as Partial<DrawnChild>
    return {
      prize_id: Number(p.prize_id),
      casing_box_prize_id: Number(p.casing_box_prize_id ?? 0),
      attr_type: Number(p.attr_type),
      attr_value: Number(p.attr_value),
      goods_id: Number(p.goods_id),
      level: Number(p.level),
      probability: Number(p.probability ?? 0),
      price: Number(p.price ?? 0),
      cost_price: Number(p.cost_price ?? 0),
      recovery_price: Number(p.recovery_price ?? 0),
      goods_type: Number(p.goods_type ?? 0),
    }
  })
}

// 对齐 CasingNotification::notify
export async function notifyCasingPaid(
  tx: Tx,
  orderId: number,
  user: {
    uid: number
    nickname: string
    avatar: string
    points: number
    userIdentity: number
    code?: string
  },
) {
  const [orderData] = await tx.select().from(mhOrder).where(eq(mhOrder.orderId, orderId)).limit(1)
  if (!orderData) throw new CasingError('訂單未找到')

  const [fullUser] = await tx
    .select({
      code: mhUser.code,
      vipLevel: mhUser.vipLevel,
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
      userIdentity: mhUser.userIdentity,
    })
    .from(mhUser)
    .where(eq(mhUser.uid, orderData.uid))
    .limit(1)

  const prizeList = await loadCasingGoodsList(orderData.masterId, tx)
  if (prizeList.length === 0) throw new CasingError('未找到賞品')
  const prizeData = buildPrizeData(prizeList)
  if (prizeData.length === 0) throw new CasingError('未找到賞品')

  let number = await generateNumber(orderData.masterId, orderData.num)
  const drawn = await drawCasingPrizes(prizeData, orderData.num, {
    code: user.code || fullUser?.code || '',
    nickname: user.nickname || fullUser?.nickname || '',
    avatar: user.avatar || fullUser?.avatar || '',
    vipLevel: Number(fullUser?.vipLevel ?? 0),
    userIdentity: Number(user.userIdentity ?? fullUser?.userIdentity ?? 0),
    totalRecharge: 0, // mh_user 未迁 total_recharge 时占位 0
  })

  const now = getHongKongNow()
  let drawPrice = 0
  let totalCostPrice = 0
  const groupLevel: Record<number, number> = {}
  const goodsIds: number[] = []
  const boxGoodsIds: number[] = []
  const domain = await getSourceDomainName()
  const goodsMeta = new Map(prizeList.map(p => [
    `${Number(p.casing_prize_id)}:${Number(p.goods_id ?? 0)}`,
    { cover: String(p.cover_pic ?? ''), name: String(p.name ?? '') },
  ]))

  const casingOrderRows: Array<typeof mhCasingOrder.$inferInsert> = []

  for (const prize of drawn) {
    number += 1
    const isBox = prize.attr_type === ATTR_TYPE_BOX
    const isUnbox = isBox ? IS_UNBOX_NO : IS_UNBOX_YES
    const actionStatus = isBox
      ? ACTION_STATUS_UNBOX
      : (prize.goods_type === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL)

    const [bag] = await tx
      .insert(mhPrizeBag)
      .values({
        uid: orderData.uid,
        orderId: orderData.orderId,
        goodsId: prize.goods_id,
        price: prize.price,
        costPrice: prize.cost_price,
        recoveryPrice: prize.recovery_price,
        sourceId: SOURCE_CASING,
        actionStatus,
        customData: JSON.stringify({ casing_id: orderData.masterId }),
        createTime: now,
      })
      .returning({ prizeBagId: mhPrizeBag.prizeBagId })
    if (!bag) throw new CasingError('賞袋更新失敗')

    casingOrderRows.push({
      orderId: orderData.orderId,
      uid: orderData.uid,
      nickname: user.nickname,
      avatar: user.avatar,
      casingId: orderData.masterId,
      casingPrizeId: prize.prize_id,
      casingBoxPrizeId: prize.casing_box_prize_id || 0,
      prizeBagId: bag.prizeBagId,
      attrType: prize.attr_type,
      attrValue: prize.attr_value,
      isUnbox,
      goodsId: prize.goods_id,
      sortNum: number,
      createTime: now,
    })

    if (isBox) boxGoodsIds.push(prize.goods_id)
    else goodsIds.push(prize.goods_id)

    if (prize.goods_type !== GOODS_TYPE_BOX) drawPrice += prize.price
    totalCostPrice += prize.cost_price
    groupLevel[prize.level] = (groupLevel[prize.level] ?? 0) + 1
    await updateLevelSortNum(orderData.masterId, prize.level, number)

    const levelName = await getCasingLevelName(prize.level)
    const meta = goodsMeta.get(`${prize.prize_id}:${prize.goods_id}`)
    await publishHighLevelPrize({
      uid: orderData.uid,
      nickname: user.nickname,
      goodsImage: getFullPath(meta?.cover, domain),
      levelName,
      levelKey: prize.level,
      goodsName: meta?.name ?? '',
    })
  }

  if (casingOrderRows.length === 0) throw new CasingError('產品庫存不足')

  await tx.insert(mhCasingOrder).values(casingOrderRows)

  if (orderData.integral > 0 || orderData.boxCoin > 0) {
    const vipIntegralRatio = Number(await getConfigValue('vip_integral_ratio', '0'))
    if (vipIntegralRatio > 0) {
      const points = orderData.integral > 0 ? orderData.integral : orderData.boxCoin
      const rewardPoints = Math.trunc((points * vipIntegralRatio) / 100)
      if (rewardPoints > 0) {
        const before = user.points
        await tx
          .update(mhUser)
          .set({ points: sql`${mhUser.points} + ${rewardPoints}` })
          .where(eq(mhUser.uid, orderData.uid))
        await tx.insert(mhPointsLog).values({
          uid: orderData.uid,
          type: POINTS_TYPE_ADD,
          before,
          num: rewardPoints,
          after: before + rewardPoints,
          introduce: '購買盒中盒積分獎勵',
          sourceId: BUY_CASING_POINTS_REWARD,
          createTime: now,
        })
        user.points = before + rewardPoints
      }
    }
  }

  if (orderData.price > 0) {
    const vipCashRatio = Number(await getConfigValue('vip_cash_ratio', '0'))
    if (vipCashRatio > 0) {
      const rewardPoints = Math.trunc((orderData.price * vipCashRatio) / 100)
      if (rewardPoints > 0) {
        const before = user.points
        await tx
          .update(mhUser)
          .set({ points: sql`${mhUser.points} + ${rewardPoints}` })
          .where(eq(mhUser.uid, orderData.uid))
        await tx.insert(mhPointsLog).values({
          uid: orderData.uid,
          type: POINTS_TYPE_ADD,
          before,
          num: rewardPoints,
          after: before + rewardPoints,
          introduce: '購買盒中盒積分獎勵',
          sourceId: BUY_CASING_POINTS_REWARD,
          createTime: now,
        })
      }
    }
  }

  await saveUserDayExpenditure(
    tx,
    orderData.uid,
    Number(orderData.realPrice),
    Number(orderData.payMode),
    FROM_CASING_ID,
    totalCostPrice,
  )
  await userStatistics(tx, {
    uid: orderData.uid,
    sourceId: orderData.sourceId,
    integral: orderData.integral,
    num: orderData.num,
    price: orderData.price,
  }, groupLevel)
  // 嵌套箱 PHP 走 LIGHT_UP_PRE；现 helper 无预点亮参数，先按普通点亮
  await addUserExhibitionLightupRecords(tx, [...new Set(goodsIds)], orderData.uid)
  await addUserExhibitionLightupRecords(tx, [...new Set(boxGoodsIds)], orderData.uid)

  await publishLimitedNotifySideEffects({
    uid: orderData.uid,
    orderId: orderData.orderId,
    userCouponId: Number(orderData.userCouponId),
    userIdentity: Number(user.userIdentity),
    drawPrice,
  })
}
