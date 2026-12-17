import 'server-only'
import { and, asc, eq, gte, gt, inArray, sql, sum } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhGoods,
  mhLimitedAssociation,
  mhLimitedBox,
  mhLimitedOrder,
  mhLimitedPrize,
  mhOrder,
  mhPointsLog,
  mhPrizeBag,
  mhUser,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { LimitedError } from '@/lib/client/limited'
import {
  addUserExhibitionLightupRecords,
  addUserWishExhibitionLightupRecords,
  publishLimitedNotifySideEffects,
  saveUserDayExpenditure,
  setUserProfit,
  userStatistics,
} from '@/lib/client/limited-side-effects'
import { drawWithStock } from '@/lib/client/lottery-rand'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const SOURCE_LIMITED = 2
const GOODS_TYPE_BOX = 4
const ACTION_STATUS_NORMAL = 0
const ACTION_STATUS_GOODSBOX = 7
const POINTS_TYPE_ADD = 1
const BUY_LIMITED_POINTS_REWARD = 7 // PointsLogModel::BUY_LIMITED_POINTS_REWARD
const SPECIAL_FIRST = 1
const SPECIAL_LAST = 2
const SPECIAL_GLOBAL = 3
const SPECIAL_PRESSURE = 4

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type SpecialPrizeMeta = {
  goods_id: number
  level: number
  send_status: number
  num?: number
}

// 对齐 LimitedNotification::generateNumber
async function generateNumber(limitedId: number, num: number): Promise<number> {
  const redis = getRedis()
  const cacheKey = buildRedisKey(`limited:number:${limitedId}`)
  let number = Number((await redis.get(cacheKey)) ?? NaN)
  if (!Number.isFinite(number)) {
    const [row] = await db
      .select({ sortNum: mhLimitedOrder.sortNum })
      .from(mhLimitedOrder)
      .where(eq(mhLimitedOrder.limitedId, limitedId))
      .orderBy(sql`${mhLimitedOrder.sortNum} desc`)
      .limit(1)
    number = Number(row?.sortNum ?? 0)
    await redis.set(cacheKey, String(number))
  }
  await redis.incrby(cacheKey, num)
  return number
}

async function loadGoods(tx: Tx, goodsId: number) {
  const [prize] = await tx
    .select({
      goodsId: mhGoods.goodsId,
      price: mhGoods.price,
      costPrice: mhGoods.costPrice,
      recoveryPrice: mhGoods.recoveryPrice,
      goodsType: mhGoods.goodsType,
    })
    .from(mhGoods)
    .where(eq(mhGoods.goodsId, goodsId))
    .limit(1)
  return prize ?? null
}

async function insertSpecialPrize(
  tx: Tx,
  args: {
    orderId: number
    uid: number
    nickname: string
    avatar: string
    limitedId: number
    limitedBoxId: number
    goodsId: number
    level: number
    specialType: number
    price: number
    costPrice: number
    recoveryPrice: number
    goodsType: number
    now: Date
  },
) {
  await tx.insert(mhLimitedOrder).values({
    orderId: args.orderId,
    uid: args.uid,
    nickname: args.nickname,
    avatar: args.avatar,
    limitedId: args.limitedId,
    limitedBoxId: args.limitedBoxId,
    limitedPrizeId: 0,
    goodsId: args.goodsId,
    level: args.level,
    specialType: args.specialType,
    sortNum: 0,
    createTime: args.now,
  })
  await tx.insert(mhPrizeBag).values({
    uid: args.uid,
    orderId: args.orderId,
    goodsId: args.goodsId,
    price: args.price,
    costPrice: args.costPrice,
    recoveryPrice: args.recoveryPrice,
    sourceId: SOURCE_LIMITED,
    actionStatus: args.goodsType === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
    customData: JSON.stringify({ limited_id: args.limitedId, limited_box_id: args.limitedBoxId }),
    createTime: args.now,
  })
  // 对齐旧特殊赏：给中奖用户记盈亏 + 展馆点亮
  await setUserProfit(tx, args.uid, args.costPrice)
  await addUserExhibitionLightupRecords(tx, [args.goodsId], args.uid)
}

async function sendFirstPrize(
  tx: Tx,
  order: { masterId: number, sonId: number },
  box: typeof mhLimitedBox.$inferSelect,
  now: Date,
) {
  const [boxNum] = await tx
    .select({
      num: sum(mhLimitedAssociation.num),
      stock: sum(mhLimitedAssociation.stock),
    })
    .from(mhLimitedAssociation)
    .where(and(
      eq(mhLimitedAssociation.limitedId, order.masterId),
      eq(mhLimitedAssociation.limitedBoxId, order.sonId),
    ))
  const totalNum = Number(boxNum?.num ?? 0)
  const stock = Number(boxNum?.stock ?? 0)
  if (totalNum <= 0) return
  const half = Math.ceil(totalNum / 2)
  if (half < stock) return // 尚未卖到半箱
  if (!box.firstData) return

  let firstData: SpecialPrizeMeta
  try {
    firstData = JSON.parse(box.firstData) as SpecialPrizeMeta
  } catch {
    return
  }
  if (!firstData || Number(firstData.send_status) !== 0) return

  const prize = await loadGoods(tx, Number(firstData.goods_id))
  if (!prize) return

  const orderList = await tx
    .select({
      orderId: mhLimitedOrder.orderId,
      uid: mhLimitedOrder.uid,
      nickname: mhLimitedOrder.nickname,
      avatar: mhLimitedOrder.avatar,
    })
    .from(mhLimitedOrder)
    .where(and(
      eq(mhLimitedOrder.limitedId, order.masterId),
      eq(mhLimitedOrder.limitedBoxId, order.sonId),
    ))
    .orderBy(asc(mhLimitedOrder.limitedOrderId))
  if (orderList.length === 0) return

  const candidates = orderList.slice(0, half)
  if (candidates.length === 0) return
  const pick = candidates[Math.floor(Math.random() * candidates.length)]!

  await insertSpecialPrize(tx, {
    orderId: pick.orderId,
    uid: pick.uid,
    nickname: pick.nickname,
    avatar: pick.avatar,
    limitedId: order.masterId,
    limitedBoxId: order.sonId,
    goodsId: prize.goodsId,
    level: Number(firstData.level),
    specialType: SPECIAL_FIRST,
    price: Number(prize.price),
    costPrice: Number(prize.costPrice),
    recoveryPrice: Number(prize.recoveryPrice),
    goodsType: Number(prize.goodsType),
    now,
  })

  firstData.send_status = 1
  await tx
    .update(mhLimitedBox)
    .set({ firstData: JSON.stringify(firstData), updateTime: now })
    .where(eq(mhLimitedBox.limitedBoxId, box.limitedBoxId))
}

async function sendLastPrize(
  tx: Tx,
  order: { masterId: number, sonId: number },
  box: typeof mhLimitedBox.$inferSelect,
  now: Date,
) {
  if (box.isFinish !== 1 || !box.lastData) return

  let lastData: SpecialPrizeMeta
  try {
    lastData = JSON.parse(box.lastData) as SpecialPrizeMeta
  } catch {
    return
  }
  if (!lastData || Number(lastData.send_status) !== 0) return

  const prize = await loadGoods(tx, Number(lastData.goods_id))
  if (!prize) return

  const orderList = await tx
    .select({
      orderId: mhLimitedOrder.orderId,
      uid: mhLimitedOrder.uid,
      nickname: mhLimitedOrder.nickname,
      avatar: mhLimitedOrder.avatar,
    })
    .from(mhLimitedOrder)
    .where(and(
      eq(mhLimitedOrder.limitedId, order.masterId),
      eq(mhLimitedOrder.limitedBoxId, order.sonId),
    ))
    .orderBy(asc(mhLimitedOrder.limitedOrderId))
  if (orderList.length === 0) return

  const half = Math.ceil(orderList.length / 2)
  const candidates = orderList.slice(half)
  if (candidates.length === 0) return
  const pick = candidates[Math.floor(Math.random() * candidates.length)]!

  await insertSpecialPrize(tx, {
    orderId: pick.orderId,
    uid: pick.uid,
    nickname: pick.nickname,
    avatar: pick.avatar,
    limitedId: order.masterId,
    limitedBoxId: order.sonId,
    goodsId: prize.goodsId,
    level: Number(lastData.level),
    specialType: SPECIAL_LAST,
    price: Number(prize.price),
    costPrice: Number(prize.costPrice),
    recoveryPrice: Number(prize.recoveryPrice),
    goodsType: Number(prize.goodsType),
    now,
  })

  lastData.send_status = 1
  await tx
    .update(mhLimitedBox)
    .set({ lastData: JSON.stringify(lastData), updateTime: now })
    .where(eq(mhLimitedBox.limitedBoxId, box.limitedBoxId))
}

async function sendGlobalPrize(
  tx: Tx,
  order: { masterId: number, sonId: number },
  box: typeof mhLimitedBox.$inferSelect,
  now: Date,
) {
  if (box.isFinish !== 1 || !box.globalData) return

  let globalData: SpecialPrizeMeta[]
  try {
    globalData = JSON.parse(box.globalData) as SpecialPrizeMeta[]
  } catch {
    return
  }
  if (!Array.isArray(globalData) || globalData.length === 0) return

  const goodsList: Array<{
    goods_id: number
    level: number
    price: number
    cost_price: number
    recovery_price: number
    goods_type: number
  }> = []

  for (let i = 0; i < globalData.length; i++) {
    const val = globalData[i]!
    if (Number(val.send_status) !== 0) continue
    const goodsInfo = await loadGoods(tx, Number(val.goods_id))
    if (!goodsInfo) continue
    const n = Math.max(0, Number(val.num ?? 0))
    for (let j = 0; j < n; j++) {
      goodsList.push({
        goods_id: Number(val.goods_id),
        level: Number(val.level),
        price: Number(goodsInfo.price),
        cost_price: Number(goodsInfo.costPrice),
        recovery_price: Number(goodsInfo.recoveryPrice),
        goods_type: Number(goodsInfo.goodsType),
      })
    }
    globalData[i] = { ...val, send_status: 1 }
  }
  if (goodsList.length === 0) return

  const orderList = await tx
    .select({
      orderId: mhLimitedOrder.orderId,
      uid: mhLimitedOrder.uid,
      nickname: mhLimitedOrder.nickname,
      avatar: mhLimitedOrder.avatar,
    })
    .from(mhLimitedOrder)
    .where(and(
      eq(mhLimitedOrder.limitedId, order.masterId),
      eq(mhLimitedOrder.limitedBoxId, order.sonId),
    ))
  if (orderList.length === 0) return

  for (const goods of goodsList) {
    const pick = orderList[Math.floor(Math.random() * orderList.length)]!
    await insertSpecialPrize(tx, {
      orderId: pick.orderId,
      uid: pick.uid,
      nickname: pick.nickname,
      avatar: pick.avatar,
      limitedId: order.masterId,
      limitedBoxId: order.sonId,
      goodsId: goods.goods_id,
      level: goods.level,
      specialType: SPECIAL_GLOBAL,
      price: goods.price,
      costPrice: goods.cost_price,
      recoveryPrice: goods.recovery_price,
      goodsType: goods.goods_type,
      now,
    })
  }

  await tx
    .update(mhLimitedBox)
    .set({ globalData: JSON.stringify(globalData), updateTime: now })
    .where(eq(mhLimitedBox.limitedBoxId, box.limitedBoxId))
}

async function sendPressurePrize(
  tx: Tx,
  order: { orderId: number, uid: number, masterId: number, sonId: number },
  box: typeof mhLimitedBox.$inferSelect,
  user: { nickname: string, avatar: string },
  now: Date,
) {
  if (box.isFinish !== 1 || !box.pressureData) return

  let pressureData: SpecialPrizeMeta
  try {
    pressureData = JSON.parse(box.pressureData) as SpecialPrizeMeta
  } catch {
    return
  }
  if (!pressureData || Number(pressureData.send_status) !== 0) return

  const prize = await loadGoods(tx, Number(pressureData.goods_id))
  if (!prize) return

  await insertSpecialPrize(tx, {
    orderId: order.orderId,
    uid: order.uid,
    nickname: user.nickname,
    avatar: user.avatar,
    limitedId: order.masterId,
    limitedBoxId: order.sonId,
    goodsId: prize.goodsId,
    level: Number(pressureData.level),
    specialType: SPECIAL_PRESSURE,
    price: Number(prize.price),
    costPrice: Number(prize.costPrice),
    recoveryPrice: Number(prize.recoveryPrice),
    goodsType: Number(prize.goodsType),
    now,
  })

  pressureData.send_status = 1
  await tx
    .update(mhLimitedBox)
    .set({ pressureData: JSON.stringify(pressureData), updateTime: now })
    .where(eq(mhLimitedBox.limitedBoxId, box.limitedBoxId))
}

// 对齐 LimitedNotification::notify：抽奖入袋 + 特殊赏 + VIP 积分 + 日流水 + 外围副作用
export async function notifyLimitedPaid(
  tx: Tx,
  orderId: number,
  user: { uid: number, nickname: string, avatar: string, points: number, userIdentity: number },
) {
  const [orderData] = await tx.select().from(mhOrder).where(eq(mhOrder.orderId, orderId)).limit(1)
  if (!orderData) throw new LimitedError('訂單未找到')

  const [boxData] = await tx
    .select()
    .from(mhLimitedBox)
    .where(and(
      eq(mhLimitedBox.limitedBoxId, orderData.sonId),
      eq(mhLimitedBox.isFinish, 0),
    ))
    .limit(1)
  if (!boxData) throw new LimitedError('箱子未找到')

  // PG 禁止对 LEFT JOIN 可空侧 FOR UPDATE：先锁 association，再 join 读奖品（对齐旧 lockForUpdate 语义）
  const lockedAssoc = await tx
    .select({
      limitedPrizeId: mhLimitedAssociation.limitedPrizeId,
      stock: mhLimitedAssociation.stock,
    })
    .from(mhLimitedAssociation)
    .where(and(
      eq(mhLimitedAssociation.limitedId, orderData.masterId),
      eq(mhLimitedAssociation.limitedBoxId, orderData.sonId),
      gt(mhLimitedAssociation.stock, 0),
    ))
    .for('update')
  if (lockedAssoc.length === 0) throw new LimitedError('未找到賞品')

  const stockByPrizeId = new Map(lockedAssoc.map(r => [Number(r.limitedPrizeId), Number(r.stock)]))
  const prizeRows = await tx
    .select({
      prize_id: mhLimitedPrize.limitedPrizeId,
      goods_id: mhLimitedPrize.goodsId,
      level: mhLimitedPrize.level,
      probability: mhLimitedPrize.probability,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
    })
    .from(mhLimitedPrize)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhLimitedPrize.goodsId))
    .where(inArray(mhLimitedPrize.limitedPrizeId, lockedAssoc.map(r => r.limitedPrizeId)))
    .orderBy(asc(mhLimitedPrize.limitedPrizeId))

  const pool = prizeRows.map(p => ({
    prize_id: Number(p.prize_id),
    goods_id: Number(p.goods_id),
    level: Number(p.level),
    probability: Number(p.probability),
    stock: stockByPrizeId.get(Number(p.prize_id)) ?? 0,
    price: Number(p.price ?? 0),
    cost_price: Number(p.cost_price ?? 0),
    recovery_price: Number(p.recovery_price ?? 0),
    goods_type: Number(p.goods_type ?? 0),
  })).filter(p => p.stock > 0)
  if (pool.length === 0) throw new LimitedError('未找到賞品')

  const surplusStock = pool.reduce((s, p) => s + p.stock, 0)
  if (orderData.num > surplusStock) throw new LimitedError('購買數量不足')

  let number = await generateNumber(orderData.masterId, orderData.num)
  const drawn = drawWithStock(pool, orderData.num)
  if (drawn.length !== orderData.num) throw new LimitedError('抽獎失敗，請稍後重試')

  const now = getHongKongNow()
  let drawPrice = 0
  let totalCostPrice = 0
  const groupLevel: Record<number, number> = {}
  const wishExhibitionGoodsData: Array<{ goods_id: number, goods_type: number, level: number }> = []
  const bagGoodsIds: number[] = []
  const bagRows: Array<{
    uid: number
    orderId: number
    goodsId: number
    price: number
    costPrice: number
    recoveryPrice: number
    sourceId: number
    actionStatus: number
    customData: string
    createTime: Date
  }> = []
  const limitedOrderRows: Array<{
    orderId: number
    uid: number
    nickname: string
    avatar: string
    limitedId: number
    limitedBoxId: number
    limitedPrizeId: number
    goodsId: number
    level: number
    specialType: number
    sortNum: number
    createTime: Date
  }> = []
  const stockDelta = new Map<number, number>() // prize_id → 扣减数量

  for (const prize of drawn) {
    number += 1
    if (prize.goods_type !== GOODS_TYPE_BOX) drawPrice += prize.price
    totalCostPrice += prize.cost_price
    bagGoodsIds.push(prize.goods_id)
    wishExhibitionGoodsData.push({
      goods_id: prize.goods_id,
      goods_type: prize.goods_type,
      level: prize.level,
    })
    groupLevel[prize.level] = (groupLevel[prize.level] ?? 0) + 1
    stockDelta.set(prize.prize_id, (stockDelta.get(prize.prize_id) ?? 0) + 1)

    bagRows.push({
      uid: orderData.uid,
      orderId: orderData.orderId,
      goodsId: prize.goods_id,
      price: prize.price,
      costPrice: prize.cost_price,
      recoveryPrice: prize.recovery_price,
      sourceId: SOURCE_LIMITED,
      actionStatus: prize.goods_type === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
      customData: JSON.stringify({ limited_id: orderData.masterId, limited_box_id: orderData.sonId }),
      createTime: now,
    })
    limitedOrderRows.push({
      orderId: orderData.orderId,
      uid: orderData.uid,
      nickname: user.nickname,
      avatar: user.avatar,
      limitedId: orderData.masterId,
      limitedBoxId: orderData.sonId,
      limitedPrizeId: prize.prize_id,
      goodsId: prize.goods_id,
      level: prize.level,
      specialType: 0,
      sortNum: number,
      createTime: now,
    })
  }

  // 对齐旧版 bulk insert，减少 Neon 串行往返
  await tx.insert(mhPrizeBag).values(bagRows)
  await tx.insert(mhLimitedOrder).values(limitedOrderRows)

  for (const [prizeId, dec] of stockDelta) {
    const stockOk = await tx
      .update(mhLimitedAssociation)
      .set({ stock: sql`${mhLimitedAssociation.stock} - ${dec}` })
      .where(and(
        eq(mhLimitedAssociation.limitedId, orderData.masterId),
        eq(mhLimitedAssociation.limitedBoxId, orderData.sonId),
        eq(mhLimitedAssociation.limitedPrizeId, prizeId),
        gte(mhLimitedAssociation.stock, dec),
      ))
      .returning({ stock: mhLimitedAssociation.stock })
    if (!stockOk[0]) throw new LimitedError('庫存更新失敗')
  }

  let box = boxData
  if (surplusStock - orderData.num <= 0) {
    await tx
      .update(mhLimitedBox)
      .set({ isFinish: 1, updateTime: now })
      .where(eq(mhLimitedBox.limitedBoxId, boxData.limitedBoxId))
    box = { ...boxData, isFinish: 1 }
  }

  const orderRef = {
    orderId: orderData.orderId,
    uid: orderData.uid,
    masterId: orderData.masterId,
    sonId: orderData.sonId,
  }
  await sendFirstPrize(tx, orderRef, box, now)
  // 每发一种特殊赏后重读箱子，避免覆盖彼此的 JSON 状态
  const [b1] = await tx.select().from(mhLimitedBox).where(eq(mhLimitedBox.limitedBoxId, box.limitedBoxId)).limit(1)
  await sendLastPrize(tx, orderRef, b1 ?? box, now)
  const [b2] = await tx.select().from(mhLimitedBox).where(eq(mhLimitedBox.limitedBoxId, box.limitedBoxId)).limit(1)
  await sendGlobalPrize(tx, orderRef, b2 ?? box, now)
  const [b3] = await tx.select().from(mhLimitedBox).where(eq(mhLimitedBox.limitedBoxId, box.limitedBoxId)).limit(1)
  await sendPressurePrize(tx, orderRef, b3 ?? box, user, now)

  let pointsBefore = user.points
  // 平台币或盲盒币支付：按 vip_integral_ratio 发积分
  if (Number(orderData.integral) > 0 || Number(orderData.boxCoin) > 0) {
    const vipIntegralRatio = Number(await getConfigValue('vip_integral_ratio', '0'))
    if (vipIntegralRatio > 0) {
      const pointsBase = Number(orderData.integral) > 0 ? Number(orderData.integral) : Number(orderData.boxCoin)
      const rewardPoints = Math.floor((pointsBase * vipIntegralRatio) / 100)
      if (rewardPoints > 0) {
        await tx
          .update(mhUser)
          .set({ points: sql`${mhUser.points} + ${rewardPoints}` })
          .where(eq(mhUser.uid, orderData.uid))
        await tx.insert(mhPointsLog).values({
          uid: orderData.uid,
          type: POINTS_TYPE_ADD,
          before: pointsBefore,
          num: rewardPoints,
          after: pointsBefore + rewardPoints,
          introduce: '購買一番賞獎勵',
          sourceId: BUY_LIMITED_POINTS_REWARD,
          createTime: now,
        })
        pointsBefore += rewardPoints
      }
    }
  }
  if (Number(orderData.price) > 0) {
    const vipCashRatio = Number(await getConfigValue('vip_cash_ratio', '0'))
    if (vipCashRatio > 0) {
      const rewardPoints = Math.floor((Number(orderData.price) * vipCashRatio) / 100)
      if (rewardPoints > 0) {
        await tx
          .update(mhUser)
          .set({ points: sql`${mhUser.points} + ${rewardPoints}` })
          .where(eq(mhUser.uid, orderData.uid))
        await tx.insert(mhPointsLog).values({
          uid: orderData.uid,
          type: POINTS_TYPE_ADD,
          before: pointsBefore,
          num: rewardPoints,
          after: pointsBefore + rewardPoints,
          introduce: '購買一番賞獎勵',
          sourceId: BUY_LIMITED_POINTS_REWARD,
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
    SOURCE_LIMITED,
    totalCostPrice,
  )
  await userStatistics(tx, {
    uid: orderData.uid,
    sourceId: Number(orderData.sourceId),
    integral: Number(orderData.integral),
    num: Number(orderData.num),
    price: Number(orderData.price),
  }, groupLevel)
  await addUserExhibitionLightupRecords(tx, bagGoodsIds, orderData.uid)
  await addUserWishExhibitionLightupRecords(
    tx,
    wishExhibitionGoodsData,
    orderData.uid,
    orderData.masterId,
    SOURCE_LIMITED,
  )
  await publishLimitedNotifySideEffects({
    uid: orderData.uid,
    orderId: orderData.orderId,
    userCouponId: Number(orderData.userCouponId),
    userIdentity: user.userIdentity,
    drawPrice,
  })
}
