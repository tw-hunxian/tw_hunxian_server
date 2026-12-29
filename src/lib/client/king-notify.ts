import 'server-only'
import { and, asc, desc, eq, lte, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoutique,
  mhGoods,
  mhIntegralLog,
  mhKing,
  mhKingCommission,
  mhKingOrder,
  mhKingPrize,
  mhKingRecord,
  mhMessage,
  mhOrder,
  mhPointsLog,
  mhPrizeBag,
  mhUser,
} from '@/db/schema'
import { getConfigValue, isThreePartyNotarizationEnabled } from '@/lib/client/boxes'
import { ceilToFenOrYuan, fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { KingError } from '@/lib/client/king'
import {
  addUserExhibitionLightupRecords,
  publishLimitedNotifySideEffects,
  saveUserDayExpenditure,
  userStatistics,
} from '@/lib/client/limited-side-effects'
import { drawWithoutStock } from '@/lib/client/lottery-rand'
import { getUserThreePartyExpenditure, parseThreePartyPrizeList } from '@/lib/client/user-expenditure'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const SOURCE_KING = 12 // PrizeBagModel::SOURCE_KING
const FROM_KING_ID = 8
const GOODS_TYPE_BOX = 4
const ACTION_STATUS_NORMAL = 0
const ACTION_STATUS_GOODSBOX = 7
const POINTS_TYPE_ADD = 1
const BUY_KING_POINTS_REWARD = 6
const INTEGRAL_TYPE_ADD = 1
const KING_COMMISSION = 19
const IS_RECEIVE_NO = 0
const IS_RECEIVE_YES = 1
const LEVEL_LAST_SORT_NUM_CACHE_TTL = 2592000
const BOUTIQUE_KEY_KING = 'king'
const HIGH_LEVEL_NAMES = ['超神款', '歐皇款'] // 对齐 PrizeRecordService 默认高级赏名

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type PrizePoolItem = {
  prize_id: number
  goods_id: number
  level: number
  probability: number
  is_king: number
  price: number
  cost_price: number
  recovery_price: number
  goods_type: number
}

type WinKingItem = {
  uid: number
  order_id: number
  king_id: number
  king_prize_id: number
  level: number
  create_time: Date
  number: number
  sort_num: number
}

async function generateNumber(kingId: number, num: number): Promise<number> {
  const redis = getRedis()
  const cacheKey = buildRedisKey(`king:number:${kingId}`)
  let number = Number((await redis.get(cacheKey)) ?? NaN)
  if (!Number.isFinite(number)) {
    const [row] = await db
      .select({ sortNum: mhKingOrder.sortNum })
      .from(mhKingOrder)
      .where(eq(mhKingOrder.kingId, kingId))
      .orderBy(desc(mhKingOrder.sortNum))
      .limit(1)
    number = Number(row?.sortNum ?? 0)
    await redis.set(cacheKey, String(number))
  }
  await redis.incrby(cacheKey, num)
  return number
}

async function updateLevelSortNum(kingId: number, level: number, currentSortNum: number) {
  const redis = getRedis()
  const key = buildRedisKey(`king:level:last_sort_num:${level}:${kingId}`)
  await redis.set(key, String(currentSortNum), 'EX', LEVEL_LAST_SORT_NUM_CACHE_TTL)
}

function commissionFen(priceFen: number, rate: number): number {
  // 对齐 bcdiv(bcmul(price, rate), 100)
  const rateFen = Math.round(Number(rate) * 100)
  return Math.trunc((Math.trunc(priceFen) * rateFen) / 10000)
}

async function sendCommission(
  tx: Tx,
  args: {
    receiveUid: number
    sourceUid: number
    sourceOrderId: number
    kingRecordId: number
    kingId: number
    integral: number
    num: number
    now: Date
  },
) {
  if (args.integral <= 0 || args.num <= 0) return
  await tx.insert(mhKingCommission).values({
    receiveUid: args.receiveUid,
    sourceUid: args.sourceUid,
    sourceOrderId: args.sourceOrderId,
    kingRecordId: args.kingRecordId,
    kingId: args.kingId,
    integral: args.integral,
    num: args.num,
    isReceive: IS_RECEIVE_NO,
    createTime: args.now,
  })
}

async function settlePrevKingCommissions(
  tx: Tx,
  receiveUid: number,
  kingId: number,
  lastCommissionId: number,
  now: Date,
) {
  const [user] = await tx
    .select({ integral: mhUser.integral, userIdentity: mhUser.userIdentity })
    .from(mhUser)
    .where(eq(mhUser.uid, receiveUid))
    .limit(1)
  if (!user) throw new KingError('領取魔王獎勵失敗')

  const [sumRow] = await tx
    .select({ total: sql<number>`coalesce(sum(${mhKingCommission.integral}), 0)` })
    .from(mhKingCommission)
    .where(and(
      eq(mhKingCommission.receiveUid, receiveUid),
      eq(mhKingCommission.kingId, kingId),
      eq(mhKingCommission.isReceive, IS_RECEIVE_NO),
      lte(mhKingCommission.kingCommissionId, lastCommissionId),
    ))
  const integralRaw = Number(sumRow?.total ?? 0)
  if (integralRaw <= 0) return

  const up = await tx
    .update(mhKingCommission)
    .set({ isReceive: IS_RECEIVE_YES })
    .where(and(
      eq(mhKingCommission.receiveUid, receiveUid),
      eq(mhKingCommission.kingId, kingId),
      eq(mhKingCommission.isReceive, IS_RECEIVE_NO),
      lte(mhKingCommission.kingCommissionId, lastCommissionId),
    ))
    .returning({ id: mhKingCommission.kingCommissionId })
  if (up.length === 0) throw new KingError('領取魔王獎勵失敗')

  const integral = ceilToFenOrYuan(integralRaw)
  const before = user.integral
  const userOk = await tx
    .update(mhUser)
    .set({ integral: sql`${mhUser.integral} + ${integral}` })
    .where(and(eq(mhUser.uid, receiveUid), eq(mhUser.integral, before)))
    .returning({ uid: mhUser.uid })
  if (!userOk[0]) throw new KingError('領取魔王獎勵失敗')

  await tx.insert(mhIntegralLog).values({
    uid: receiveUid,
    type: INTEGRAL_TYPE_ADD,
    before,
    num: integral,
    after: before + integral,
    introduce: '魔王獎勵',
    sourceId: KING_COMMISSION,
    createTime: now,
  })

  const money = fenToYuan(integral)
  await tx.insert(mhMessage).values({
    title: '大魔王獎勵',
    content: `您已獲得大魔王獎勵 ${money} 水晶`,
    isRelease: 1,
    toUid: receiveUid,
    isAll: 0,
    createTime: now,
    updateTime: now,
  })
}

async function sendKingRewards(
  tx: Tx,
  orderData: typeof mhOrder.$inferSelect,
  winKingData: WinKingItem[],
  now: Date,
) {
  const [kingData] = await tx
    .select({ commissionRate: mhKing.commissionRate })
    .from(mhKing)
    .where(eq(mhKing.kingId, orderData.masterId))
    .limit(1)
  const rate = Number(kingData?.commissionRate ?? 0)

  if (winKingData.length === 0) {
    if (rate <= 0) return
    const [kingRecord] = await tx
      .select()
      .from(mhKingRecord)
      .where(eq(mhKingRecord.kingId, orderData.masterId))
      .orderBy(desc(mhKingRecord.kingRecordId))
      .limit(1)
    if (!kingRecord) return
    const commissionIntegral = commissionFen(Number(orderData.realPrice), rate)
    await sendCommission(tx, {
      receiveUid: kingRecord.uid,
      sourceUid: orderData.uid,
      sourceOrderId: orderData.orderId,
      kingRecordId: kingRecord.kingRecordId,
      kingId: orderData.masterId,
      integral: commissionIntegral,
      num: orderData.num,
      now,
    })
    return
  }

  // 对齐旧版：commission_rate<=0 时即使抽中魔王也不写 king_record / 分佣
  if (rate <= 0) return

  const winKingCount = winKingData.length
  const singlePrice = Math.trunc(Number(orderData.realPrice) / Number(orderData.num))

  for (let i = 0; i <= winKingCount; i++) {
    const [kingRecord] = await tx
      .select()
      .from(mhKingRecord)
      .where(eq(mhKingRecord.kingId, orderData.masterId))
      .orderBy(desc(mhKingRecord.kingRecordId))
      .limit(1)

    if (!kingRecord) {
      const first = winKingData[i]!
      await tx.insert(mhKingRecord).values({
        uid: first.uid,
        orderId: first.order_id,
        kingId: first.king_id,
        kingPrizeId: first.king_prize_id,
        level: first.level,
        sortNum: first.sort_num,
        createTime: first.create_time,
      })
      continue
    }

    let count: number
    if (i === winKingCount) {
      count = Number(orderData.num) - winKingData[i - 1]!.number
      if (count <= 0) break
    }
    else {
      count = i === 0
        ? winKingData[i]!.number
        : winKingData[i]!.number - winKingData[i - 1]!.number
    }

    const commissionIntegral = commissionFen(singlePrice * count, rate)
    await sendCommission(tx, {
      receiveUid: kingRecord.uid,
      sourceUid: orderData.uid,
      sourceOrderId: orderData.orderId,
      kingRecordId: kingRecord.kingRecordId,
      kingId: orderData.masterId,
      integral: commissionIntegral,
      num: count,
      now,
    })

    if (i === winKingCount) break

    const win = winKingData[i]!
    await tx.insert(mhKingRecord).values({
      uid: win.uid,
      orderId: win.order_id,
      kingId: win.king_id,
      kingPrizeId: win.king_prize_id,
      level: win.level,
      sortNum: win.sort_num,
      createTime: win.create_time,
    })

    const [lastCommission] = await tx
      .select({ id: mhKingCommission.kingCommissionId })
      .from(mhKingCommission)
      .where(and(
        eq(mhKingCommission.receiveUid, kingRecord.uid),
        eq(mhKingCommission.kingId, kingRecord.kingId),
        eq(mhKingCommission.isReceive, IS_RECEIVE_NO),
      ))
      .orderBy(desc(mhKingCommission.kingCommissionId))
      .limit(1)
    if (!lastCommission) throw new KingError('領取魔王獎勵失敗')

    await settlePrevKingCommissions(tx, kingRecord.uid, kingRecord.kingId, lastCommission.id, now)
  }
}

async function getKingLevelName(level: number): Promise<string> {
  const [row] = await db
    .select({ levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(and(
      eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_KING),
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
      source_type: 'king',
      goods_name: args.goodsName,
    },
  }))
}

async function drawKingPrizes(
  pool: PrizePoolItem[],
  num: number,
  user: { uid: number, code: string, nickname: string, avatar: string, vipLevel: number, userIdentity: number },
): Promise<PrizePoolItem[]> {
  if (!(await isThreePartyNotarizationEnabled())) {
    const drawn = drawWithoutStock(pool, num)
    if (drawn.length !== num) throw new KingError('抽獎失敗，請稍後重試')
    return drawn
  }

  const expenditure = await getUserThreePartyExpenditure(user.uid)
  // 对齐旧 KingNotification 三方公证抽奖
  const res = await fetch('https://lemon-tw.mystixo.com/api/v1/mw', {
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
  if (!res.ok) throw new KingError('三方請求失敗')
  const arr = parseThreePartyPrizeList(await res.json(), num)
  if (!arr) throw new KingError('三方請求失敗')
  return arr.map((item) => {
    const p = item as Partial<PrizePoolItem>
    return {
      prize_id: Number(p.prize_id),
      goods_id: Number(p.goods_id),
      level: Number(p.level),
      probability: Number(p.probability ?? 0),
      is_king: Number(p.is_king ?? 0),
      price: Number(p.price ?? 0),
      cost_price: Number(p.cost_price ?? 0),
      recovery_price: Number(p.recovery_price ?? 0),
      goods_type: Number(p.goods_type ?? 0),
    }
  })
}

// 对齐 KingNotification::notify
export async function notifyKingPaid(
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
  if (!orderData) throw new KingError('訂單未找到')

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
      prize_id: mhKingPrize.kingPrizeId,
      goods_id: mhKingPrize.goodsId,
      level: mhKingPrize.level,
      probability: mhKingPrize.probability,
      is_king: mhKingPrize.isKing,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
      cover_pic: mhGoods.coverPic,
      goods_name: mhGoods.name,
    })
    .from(mhKingPrize)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhKingPrize.goodsId))
    .where(and(
      eq(mhKingPrize.kingId, orderData.masterId),
      eq(mhKingPrize.status, 0),
    ))
    .orderBy(desc(mhGoods.price), asc(mhKingPrize.kingPrizeId))

  const pool: PrizePoolItem[] = prizeRows.map(p => ({
    prize_id: Number(p.prize_id),
    goods_id: Number(p.goods_id),
    level: Number(p.level),
    probability: Number(p.probability),
    is_king: Number(p.is_king ?? 0),
    price: Number(p.price ?? 0),
    cost_price: Number(p.cost_price ?? 0),
    recovery_price: Number(p.recovery_price ?? 0),
    goods_type: Number(p.goods_type ?? 0),
  }))
  if (pool.length === 0) throw new KingError('未找到賞品')

  let number = await generateNumber(orderData.masterId, orderData.num)
  const drawn = await drawKingPrizes(pool, orderData.num, {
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
  const winKingData: WinKingItem[] = []
  const kingOrderRows: Array<typeof mhKingOrder.$inferInsert> = []
  const bagRows: Array<typeof mhPrizeBag.$inferInsert> = []
  const bagGoodsIds: number[] = []
  const domain = await getSourceDomainName()
  const goodsMeta = new Map(prizeRows.map(p => [
    Number(p.prize_id),
    { cover: String(p.cover_pic ?? ''), name: String(p.goods_name ?? '') },
  ]))

  for (let key = 0; key < drawn.length; key++) {
    const prize = drawn[key]!
    number += 1
    kingOrderRows.push({
      orderId: orderData.orderId,
      uid: orderData.uid,
      nickname: user.nickname,
      avatar: user.avatar,
      kingId: orderData.masterId,
      kingPrizeId: prize.prize_id,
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
      sourceId: SOURCE_KING,
      actionStatus: prize.goods_type === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
      customData: JSON.stringify({ king_id: orderData.masterId }),
      createTime: now,
    })
    bagGoodsIds.push(prize.goods_id)
    groupLevel[prize.level] = (groupLevel[prize.level] ?? 0) + 1

    if (prize.is_king > 0) {
      winKingData.push({
        uid: orderData.uid,
        order_id: orderData.orderId,
        king_id: orderData.masterId,
        king_prize_id: prize.prize_id,
        level: prize.level,
        create_time: now,
        number: key + 1,
        sort_num: number,
      })
    }
    await updateLevelSortNum(orderData.masterId, prize.level, number)

    const levelName = await getKingLevelName(prize.level)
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

  if (kingOrderRows.length === 0) throw new KingError('產品庫存不足')

  await tx.insert(mhKingOrder).values(kingOrderRows)
  await tx.insert(mhPrizeBag).values(bagRows)
  await sendKingRewards(tx, orderData, winKingData, now)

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
          introduce: '購買魔王積分獎勵',
          sourceId: BUY_KING_POINTS_REWARD,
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
          introduce: '購買魔王積分獎勵',
          sourceId: BUY_KING_POINTS_REWARD,
          createTime: now,
        })
      }
    }
  }

  const totalCostPrice = bagRows.reduce((s, r) => s + Number(r.costPrice ?? 0), 0)
  await saveUserDayExpenditure(
    tx,
    orderData.uid,
    Number(orderData.realPrice),
    Number(orderData.payMode),
    FROM_KING_ID,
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

  await publishLimitedNotifySideEffects({
    uid: orderData.uid,
    orderId: orderData.orderId,
    userCouponId: Number(orderData.userCouponId),
    userIdentity: Number(user.userIdentity),
    drawPrice,
  })
}
