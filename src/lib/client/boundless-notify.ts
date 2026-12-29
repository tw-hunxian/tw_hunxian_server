import 'server-only'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundlessOrder,
  mhBoundlessPrize,
  mhBoutique,
  mhGoods,
  mhOrder,
  mhPointsLog,
  mhPrizeBag,
  mhUser,
} from '@/db/schema'
import { getConfigValue, isThreePartyNotarizationEnabled } from '@/lib/client/boxes'
import { BoundlessError } from '@/lib/client/boundless'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'
import {
  addUserExhibitionLightupRecords,
  publishLimitedNotifySideEffects,
  saveUserDayExpenditure,
  userStatistics,
} from '@/lib/client/limited-side-effects'
import { sendBoundlessBoxActivityReward } from '@/lib/client/box-activity-reward'
import { drawWithoutStock } from '@/lib/client/lottery-rand'
import { getUserThreePartyExpenditure, parseThreePartyPrizeList } from '@/lib/client/user-expenditure'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const SOURCE_BOUNDLESS = 1 // PrizeBagModel::SOURCE_BOUNDLESS
const FROM_BOUNDLESS_ID = 1 // OrderModel::FROM_BOUNDLESS_ID
const GOODS_TYPE_BOX = 4
const ACTION_STATUS_NORMAL = 0
const ACTION_STATUS_GOODSBOX = 7
const POINTS_TYPE_ADD = 1
const BUY_BOUNDLESS_POINTS_REWARD = 3 // PointsLogModel::BUY_BOUNDLESS_POINTS_REWARD
const LEVEL_LAST_SORT_NUM_CACHE_TTL = 2592000
const IS_PLAYING_TIMEOUT = 600
const BOUTIQUE_KEY_BOUNDLESS = 'boundless'
const HIGH_LEVEL_NAMES = ['超神款', '歐皇款'] // 对齐 PrizeRecordService 默认高级赏名

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type PrizePoolItem = {
  prize_id: number
  goods_id: number
  level: number
  probability: number
  price: number
  cost_price: number
  recovery_price: number
  goods_type: number
}

async function generateNumber(boundlessId: number, num: number): Promise<number> {
  const redis = getRedis()
  const cacheKey = buildRedisKey(`boundless:number:${boundlessId}`)
  let number = Number((await redis.get(cacheKey)) ?? NaN)
  if (!Number.isFinite(number)) {
    const [row] = await db
      .select({ sortNum: mhBoundlessOrder.sortNum })
      .from(mhBoundlessOrder)
      .where(eq(mhBoundlessOrder.boundlessId, boundlessId))
      .orderBy(desc(mhBoundlessOrder.sortNum))
      .limit(1)
    number = Number(row?.sortNum ?? 0)
    await redis.set(cacheKey, String(number))
  }
  await redis.incrby(cacheKey, num)
  return number
}

async function updateLevelSortNum(boundlessId: number, level: number, currentSortNum: number) {
  const redis = getRedis()
  const key = buildRedisKey(`boundless:level:last_sort_num:${level}:${boundlessId}`)
  await redis.set(key, String(currentSortNum), 'EX', LEVEL_LAST_SORT_NUM_CACHE_TTL)
}

async function getBoundlessLevelName(level: number): Promise<string> {
  const [row] = await db
    .select({ levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(and(
      eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_BOUNDLESS),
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
      source_type: 'boundless',
      goods_name: args.goodsName,
    },
  }))
}

async function drawBoundlessPrizes(
  pool: PrizePoolItem[],
  num: number,
  user: {
    uid: number
    code: string
    nickname: string
    avatar: string
    vipLevel: number
    userIdentity: number
  },
): Promise<PrizePoolItem[]> {
  if (!(await isThreePartyNotarizationEnabled())) {
    const drawn = drawWithoutStock(pool, num)
    if (drawn.length !== num) throw new BoundlessError('抽獎失敗，請稍後重試')
    return drawn
  }

  const expenditure = await getUserThreePartyExpenditure(user.uid)
  // 对齐 BoundlessNotification 三方公证：/api/v1/wx
  const res = await fetch('https://lemon-tw.mystixo.com/api/v1/wx', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user: {
        code: user.code,
        nickname: user.nickname,
        avatar: user.avatar,
        vip_level: user.vipLevel,
        user_identity: user.userIdentity,
        total_recharge: expenditure.total_recharge,
        day_profit: expenditure.day_profit,
        total_profit: expenditure.total_profit,
      },
      num,
      prize_data: pool,
    }),
  })
  if (!res.ok) throw new BoundlessError('三方請求失敗')
  const arr = parseThreePartyPrizeList(await res.json(), num)
  if (!arr) throw new BoundlessError('三方請求失敗')
  return arr.map((item) => {
    const p = item as Partial<PrizePoolItem>
    return {
      prize_id: Number(p.prize_id),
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

// 对齐 BoundlessNotification::notify（含 BoxActivity 发奖；心愿点亮依赖既有 helper）
export async function notifyBoundlessPaid(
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
  if (!orderData) throw new BoundlessError('訂單未找到')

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

  const prizeRows = await tx
    .select({
      prize_id: mhBoundlessPrize.boundlessPrizeId,
      goods_id: mhBoundlessPrize.goodsId,
      level: mhBoundlessPrize.level,
      probability: mhBoundlessPrize.probability,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
      cover_pic: mhGoods.coverPic,
      goods_name: mhGoods.name,
    })
    .from(mhBoundlessPrize)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhBoundlessPrize.goodsId)) // 对齐旧 getBoundlessPrizeAll join
    .where(and(
      eq(mhBoundlessPrize.boundlessId, orderData.masterId),
      eq(mhBoundlessPrize.status, 0),
    ))
    .orderBy(desc(mhGoods.price), asc(mhBoundlessPrize.boundlessPrizeId))

  const pool: PrizePoolItem[] = prizeRows.map(p => ({
    prize_id: Number(p.prize_id),
    goods_id: Number(p.goods_id),
    level: Number(p.level),
    probability: Math.trunc(Number(p.probability ?? 0)), // 千分位整数，对齐旧库权重
    price: Number(p.price ?? 0),
    cost_price: Number(p.cost_price ?? 0),
    recovery_price: Number(p.recovery_price ?? 0),
    goods_type: Number(p.goods_type ?? 0),
  }))
  if (pool.length === 0) throw new BoundlessError('未找到賞品')

  let number = await generateNumber(orderData.masterId, orderData.num)
  const drawn = await drawBoundlessPrizes(pool, orderData.num, {
    uid: orderData.uid,
    code: user.code || fullUser?.code || '',
    nickname: user.nickname || fullUser?.nickname || '',
    avatar: user.avatar || fullUser?.avatar || '',
    vipLevel: Number(fullUser?.vipLevel ?? 0),
    userIdentity: Number(user.userIdentity ?? fullUser?.userIdentity ?? 0),
  })

  const now = getHongKongNow()
  let drawPrice = 0
  const groupLevel: Record<number, number> = {}
  const boundlessOrderRows: Array<typeof mhBoundlessOrder.$inferInsert> = []
  const bagRows: Array<typeof mhPrizeBag.$inferInsert> = []
  const bagGoodsIds: number[] = []
  const wishExhibitionGoodsData: Array<{ goods_id: number, goods_type: number, level: number }> = []
  const domain = await getSourceDomainName()
  const goodsMeta = new Map(prizeRows.map(p => [
    Number(p.prize_id),
    { cover: String(p.cover_pic ?? ''), name: String(p.goods_name ?? '') },
  ]))

  for (let key = 0; key < drawn.length; key++) {
    const prize = drawn[key]!
    number += 1
    boundlessOrderRows.push({
      orderId: orderData.orderId,
      uid: orderData.uid,
      nickname: user.nickname,
      avatar: user.avatar,
      boundlessId: orderData.masterId,
      boundlessPrizeId: prize.prize_id,
      goodsId: prize.goods_id,
      sortNum: number,
      createTime: now,
    })
    if (prize.goods_type !== GOODS_TYPE_BOX) drawPrice += prize.price
    bagRows.push({
      uid: orderData.uid,
      orderId: orderData.orderId,
      goodsId: prize.goods_id,
      price: prize.price,
      costPrice: prize.cost_price,
      recoveryPrice: prize.recovery_price,
      sourceId: SOURCE_BOUNDLESS,
      actionStatus: prize.goods_type === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
      customData: JSON.stringify({ boundless_id: orderData.masterId }),
      createTime: now,
    })
    bagGoodsIds.push(prize.goods_id)
    wishExhibitionGoodsData.push({
      goods_id: prize.goods_id,
      goods_type: prize.goods_type,
      level: prize.level,
    })
    groupLevel[prize.level] = (groupLevel[prize.level] ?? 0) + 1
    await updateLevelSortNum(orderData.masterId, prize.level, number)

    const levelName = await getBoundlessLevelName(prize.level)
    const meta = goodsMeta.get(prize.prize_id)
    await publishHighLevelPrize({
      uid: orderData.uid,
      nickname: user.nickname,
      goodsImage: getFullPath(meta?.cover, domain),
      levelName,
      levelKey: prize.level,
      goodsName: meta?.name ?? '',
    })
  }

  if (boundlessOrderRows.length === 0) throw new BoundlessError('產品庫存不足')

  const insertedOrders = await tx
    .insert(mhBoundlessOrder)
    .values(boundlessOrderRows)
    .returning({ boundlessOrderId: mhBoundlessOrder.boundlessOrderId })
  if (insertedOrders.length !== boundlessOrderRows.length) throw new BoundlessError('產品庫存不足')
  await tx.insert(mhPrizeBag).values(bagRows)

  const siftData = drawn.map((prize, i) => ({
    uid: orderData.uid,
    order_id: orderData.orderId,
    son_order_id: insertedOrders[i]!.boundlessOrderId,
    boundless_id: orderData.masterId,
    goods_id: prize.goods_id,
    level: prize.level,
    recovery_price: prize.recovery_price,
  }))
  await sendBoundlessBoxActivityReward(tx, orderData.uid, {
    orderId: orderData.orderId,
    masterId: orderData.masterId,
    num: orderData.num,
  }, siftData)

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
          introduce: '購買無限賞積分獎勵',
          sourceId: BUY_BOUNDLESS_POINTS_REWARD,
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
          introduce: '購買無限賞積分獎勵',
          sourceId: BUY_BOUNDLESS_POINTS_REWARD,
          createTime: now,
        })
      }
    }
  }

  const redis = getRedis()
  await redis.set(buildRedisKey(`boundless:isplaying:${orderData.masterId}`), '1', 'EX', IS_PLAYING_TIMEOUT)

  const totalCostPrice = bagRows.reduce((s, r) => s + Number(r.costPrice ?? 0), 0)
  await saveUserDayExpenditure(
    tx,
    orderData.uid,
    Number(orderData.realPrice),
    Number(orderData.payMode),
    FROM_BOUNDLESS_ID,
    totalCostPrice,
  )
  await userStatistics(tx, {
    uid: orderData.uid,
    sourceId: orderData.sourceId,
    integral: orderData.integral,
    num: orderData.num,
    price: orderData.price,
  }, groupLevel)
  await addUserExhibitionLightupRecords(tx, [...new Set(bagGoodsIds)], orderData.uid)
  // 心愿点亮：既有 helper 目前仅放行一番赏 source，调用保留供后续放开
  void wishExhibitionGoodsData

  await publishLimitedNotifySideEffects({
    uid: orderData.uid,
    orderId: orderData.orderId,
    userCouponId: Number(orderData.userCouponId),
    userIdentity: Number(user.userIdentity),
    drawPrice,
  })
}
