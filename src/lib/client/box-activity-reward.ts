import 'server-only'
import { and, count, desc, eq, gte, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoxActivity,
  mhBoxActivityBind,
  mhBoxActivityRecord,
  mhBoxActivityReward,
  mhBoxCoinLog,
  mhCoupon,
  mhGoods,
  mhIntegralLog,
  mhPrizeBag,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
} from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import { setUserProfit } from '@/lib/client/limited-side-effects'
import {
  getHongKongDateString,
  getHongKongNow,
  getHongKongYesterdayEndUnix,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

const BOX_TYPE_BOUNDLESS = 1
const REWARD_TYPE_PERCENTAGE = 1
const REWARD_TYPE_INTEGRAL = 2
const REWARD_TYPE_GOODS = 3
const REWARD_TYPE_COUPON = 4
const REWARD_TYPE_GUARANTEE = 5
const REWARD_COIN_TYPE_INTEGRAL = 1
const REWARD_COIN_TYPE_BOX_COIN = 3
const IS_RELEASE_SHOW = 1
const STATUS_NORMAL = 0
const TYPE_ADD = 1
const INTEGRAL_SRC_BOX_ACTIVITY = 21 // IntegralLogModel::BOX_ACTIVITY_REWARD
const BOX_COIN_SRC_BOX_ACTIVITY = 13 // BoxCoinLogModel::BOX_ACTIVITY_REWARD
const SOURCE_BOX_ACTIVITY = 14 // PrizeBagModel::SOURCE_BOX_ACTIVITY
const SOURCE_GUARANTEE = 16 // PrizeBagModel::SOURCE_GUARANTEE
const ACTION_STATUS_NORMAL = 0
const ACTION_STATUS_GOODSBOX = 7
const GOODS_TYPE_BOX = 4
const EXPIRE_TYPE_DAY = 1
const SOURCE_ID_BOX_ACTIVITY = 7 // UserCouponsModel::SOURCE_ID_BOX_ACTIVITY
const BOX_TYPE_STAGES = 5

export class BoxActivityRewardError extends Error {
  constructor(message = '活動獎勵發放失敗') {
    super(message)
    this.name = 'BoxActivityRewardError'
  }
}

export type BoxActivitySiftItem = {
  uid: number
  order_id: number
  son_order_id: number
  boundless_id: number
  goods_id: number
  level: number
  recovery_price: number
}

export type StagesBoxActivitySiftItem = {
  uid: number
  order_id: number
  son_order_id: number
  stages_id: number
  stages_barrier_id: number
  barrier_num: number
  recovery_price: number
}

type RewardRow = {
  boxActivityId: number
  boxType: number
  rewardType: number
  releaseTime: Date | string | null
  rewardCoinType: number
  rewardCondition: number
  rewardValue: string
  num: number
  maxRewardNum: number
  coherentNum: number
}

type BindActivity = {
  boxActivityId: number
  boxType: number
  rewardType: number
  releaseTime: Date | string | null
  rewardCoinType: number
  masterId: number
}

// 对齐 bcmul(bcdiv(bcmul(recovery, percent/100), 100), 100) 默认 scale 0
function calcPercentageFen(recoveryPrice: number, rewardValuePercent: string | number): number {
  const ratio = Number(rewardValuePercent) / 100
  const step1 = Math.trunc(Number(recoveryPrice) * ratio)
  const step2 = Math.trunc(step1 / 100)
  return Math.trunc(step2 * 100)
}

async function creditIntegralOrBoxCoin(
  tx: Tx,
  uid: number,
  coinType: number,
  amount: number,
  now: Date,
): Promise<void> {
  if (coinType === REWARD_COIN_TYPE_INTEGRAL) {
    const [u] = await tx
      .select({ integral: mhUser.integral, userIdentity: mhUser.userIdentity })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!u) throw new BoxActivityRewardError('活動獎勵發放失敗')
    const before = Number(u.integral)
    const updated = await tx
      .update(mhUser)
      .set({ integral: sql`${mhUser.integral} + ${amount}`, updateTime: now })
      .where(and(eq(mhUser.uid, uid), eq(mhUser.integral, before)))
      .returning({ uid: mhUser.uid })
    if (!updated[0]) throw new BoxActivityRewardError('活動獎勵發放失敗')

    const [log] = await tx.insert(mhIntegralLog).values({
      uid,
      type: TYPE_ADD,
      before,
      num: amount,
      after: before + amount,
      introduce: '活動獎勵',
      sourceId: INTEGRAL_SRC_BOX_ACTIVITY,
      createTime: now,
    }).returning({ id: mhIntegralLog.integralLogId })
    if (!log) throw new BoxActivityRewardError('活動獎勵發放失敗')

    if (Number(u.userIdentity) === 0) {
      await getRedis().publish(buildRedisKey('asyncHelper'), JSON.stringify({
        route: 'Asyn\\AlarmAysn',
        params: { action: 'integral', masterId: log.id },
      }))
    }
    await setUserProfit(tx, uid, amount)
    return
  }

  if (coinType === REWARD_COIN_TYPE_BOX_COIN) {
    const [u] = await tx
      .select({ boxCoin: mhUser.boxCoin })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!u) throw new BoxActivityRewardError('活動獎勵發放失敗')
    const before = Number(u.boxCoin)
    const updated = await tx
      .update(mhUser)
      .set({ boxCoin: sql`${mhUser.boxCoin} + ${amount}`, updateTime: now })
      .where(and(eq(mhUser.uid, uid), eq(mhUser.boxCoin, before)))
      .returning({ uid: mhUser.uid })
    if (!updated[0]) throw new BoxActivityRewardError('活動獎勵發放失敗')

    await tx.insert(mhBoxCoinLog).values({
      uid,
      type: TYPE_ADD,
      before,
      num: amount,
      after: before + amount,
      introduce: '活動獎勵',
      sourceId: BOX_COIN_SRC_BOX_ACTIVITY,
      createTime: now,
    })
    await setUserProfit(tx, uid, amount)
    return
  }

  throw new BoxActivityRewardError('活動獎勵發放失敗') // 暂不支持其它币种
}

async function getBoxBindActivity(tx: Tx, masterId: number, boxType: number): Promise<BindActivity | null> {
  const [row] = await tx
    .select({
      boxActivityId: mhBoxActivity.boxActivityId,
      boxType: mhBoxActivity.boxType,
      rewardType: mhBoxActivity.rewardType,
      releaseTime: mhBoxActivity.releaseTime,
      rewardCoinType: mhBoxActivity.rewardCoinType,
      masterId: mhBoxActivityBind.masterId,
    })
    .from(mhBoxActivity)
    .innerJoin(mhBoxActivityBind, eq(mhBoxActivityBind.boxActivityId, mhBoxActivity.boxActivityId))
    .where(and(
      eq(mhBoxActivityBind.masterId, masterId),
      eq(mhBoxActivity.boxType, boxType),
      eq(mhBoxActivity.isRelease, IS_RELEASE_SHOW),
      eq(mhBoxActivity.status, STATUS_NORMAL),
      eq(mhBoxActivityBind.status, STATUS_NORMAL),
    ))
    .orderBy(desc(mhBoxActivity.boxActivityId))
    .limit(1)
  return row ?? null
}

async function getRewardData(tx: Tx, boxActivityId: number): Promise<RewardRow[]> {
  return tx
    .select({
      boxActivityId: mhBoxActivity.boxActivityId,
      boxType: mhBoxActivity.boxType,
      rewardType: mhBoxActivity.rewardType,
      releaseTime: mhBoxActivity.releaseTime,
      rewardCoinType: mhBoxActivity.rewardCoinType,
      rewardCondition: mhBoxActivityReward.rewardCondition,
      rewardValue: mhBoxActivityReward.rewardValue,
      num: mhBoxActivityReward.num,
      maxRewardNum: mhBoxActivityReward.maxRewardNum,
      coherentNum: mhBoxActivityReward.coherentNum,
    })
    .from(mhBoxActivityReward)
    .innerJoin(mhBoxActivity, eq(mhBoxActivity.boxActivityId, mhBoxActivityReward.boxActivityId))
    .where(and(
      eq(mhBoxActivityReward.boxActivityId, boxActivityId),
      eq(mhBoxActivityReward.status, STATUS_NORMAL),
      eq(mhBoxActivity.isRelease, IS_RELEASE_SHOW),
      eq(mhBoxActivity.status, STATUS_NORMAL),
    ))
}

async function getTodayRewardNumByCondition(
  tx: Tx,
  uid: number,
  boxActivityId: number,
  masterId: number,
): Promise<Record<number, { reward_num: number }>> {
  const todayStart = `${getHongKongDateString()}T00:00:00+08:00`
  const rows = await tx
    .select({
      rewardCondition: mhBoxActivityRecord.rewardCondition,
      rewardNum: count(),
    })
    .from(mhBoxActivityRecord)
    .where(and(
      eq(mhBoxActivityRecord.uid, uid),
      eq(mhBoxActivityRecord.boxActivityId, boxActivityId),
      eq(mhBoxActivityRecord.masterId, masterId),
      gte(mhBoxActivityRecord.createTime, new Date(todayStart)),
    ))
    .groupBy(mhBoxActivityRecord.rewardCondition)

  const map: Record<number, { reward_num: number }> = {}
  for (const r of rows) {
    map[Number(r.rewardCondition)] = { reward_num: Number(r.rewardNum) }
  }
  return map
}

async function getTodayRewardNum(
  tx: Tx,
  uid: number,
  boxActivityId: number,
  masterId: number,
): Promise<number> {
  const todayStart = `${getHongKongDateString()}T00:00:00+08:00`
  const [row] = await tx
    .select({ cnt: count() })
    .from(mhBoxActivityRecord)
    .where(and(
      eq(mhBoxActivityRecord.uid, uid),
      eq(mhBoxActivityRecord.boxActivityId, boxActivityId),
      eq(mhBoxActivityRecord.masterId, masterId),
      gte(mhBoxActivityRecord.createTime, new Date(todayStart)),
    ))
  return Number(row?.cnt ?? 0)
}

function takeDailySlot(
  rewardNumArr: Record<number, { reward_num: number }>,
  level: number,
  maxRewardNum: number,
): boolean {
  if (!(maxRewardNum > 0)) return true
  const cur = rewardNumArr[level]?.reward_num ?? 0
  if (cur >= maxRewardNum) return false
  rewardNumArr[level] = { reward_num: cur + 1 }
  return true
}

async function sendBoundlessPercentage(
  tx: Tx,
  uid: number,
  bindActivity: BindActivity,
  rewardList: RewardRow[],
  siftData: BoxActivitySiftItem[],
  rewardNumArr: Record<number, { reward_num: number }>,
  now: Date,
): Promise<void> {
  if (!rewardList.length || !siftData.length) throw new BoxActivityRewardError('活動獎勵發放失敗')

  const byLevel = new Map(rewardList.map(r => [Number(r.rewardCondition), r]))
  let integral = 0
  const recordData: Array<typeof mhBoxActivityRecord.$inferInsert> = []

  for (const val of siftData) {
    const cfg = byLevel.get(Number(val.level))
    if (!cfg) continue
    const num = calcPercentageFen(val.recovery_price, cfg.rewardValue)
    if (num < 100) continue
    if (!takeDailySlot(rewardNumArr, val.level, Number(cfg.maxRewardNum))) continue

    integral += num
    recordData.push({
      uid,
      orderId: val.order_id,
      sonOrderId: val.son_order_id,
      boxActivityId: cfg.boxActivityId,
      boxType: cfg.boxType,
      rewardType: cfg.rewardType,
      rewardCoinType: cfg.rewardCoinType,
      masterId: val.boundless_id,
      rewardCondition: val.level,
      rewardValue: num,
      createTime: now,
    })
  }

  if (!recordData.length) return
  await creditIntegralOrBoxCoin(tx, uid, bindActivity.rewardCoinType, integral, now)
  await tx.insert(mhBoxActivityRecord).values(recordData)
}

async function sendBoundlessIntegral(
  tx: Tx,
  uid: number,
  bindActivity: BindActivity,
  rewardList: RewardRow[],
  siftData: BoxActivitySiftItem[],
  rewardNumArr: Record<number, { reward_num: number }>,
  now: Date,
): Promise<void> {
  if (!rewardList.length || !siftData.length) throw new BoxActivityRewardError('活動獎勵發放失敗')

  const byLevel = new Map(rewardList.map(r => [Number(r.rewardCondition), r]))
  let integral = 0
  const recordData: Array<typeof mhBoxActivityRecord.$inferInsert> = []

  for (const val of siftData) {
    const cfg = byLevel.get(Number(val.level))
    if (!cfg) continue
    const num = yuanToFen(cfg.rewardValue)
    if (num < 100) continue
    if (!takeDailySlot(rewardNumArr, val.level, Number(cfg.maxRewardNum))) continue

    integral += num
    recordData.push({
      uid,
      orderId: val.order_id,
      sonOrderId: val.son_order_id,
      boxActivityId: cfg.boxActivityId,
      boxType: cfg.boxType,
      rewardType: cfg.rewardType,
      rewardCoinType: cfg.rewardCoinType,
      masterId: val.boundless_id,
      rewardCondition: val.level,
      rewardValue: num,
      createTime: now,
    })
  }

  if (!recordData.length) return
  await creditIntegralOrBoxCoin(tx, uid, bindActivity.rewardCoinType, integral, now)
  await tx.insert(mhBoxActivityRecord).values(recordData)
}

async function sendBoundlessGoods(
  tx: Tx,
  uid: number,
  rewardList: RewardRow[],
  siftData: BoxActivitySiftItem[],
  rewardNumArr: Record<number, { reward_num: number }>,
  now: Date,
): Promise<void> {
  if (!rewardList.length || !siftData.length) throw new BoxActivityRewardError('活動獎勵發放失敗')

  const goodsIds = [...new Set(rewardList.map(r => Number(r.rewardValue)).filter(id => id > 0))]
  if (!goodsIds.length) throw new BoxActivityRewardError('活動獎勵發放失敗')
  const goodsRows = await tx
    .select({
      goodsId: mhGoods.goodsId,
      price: mhGoods.price,
      costPrice: mhGoods.costPrice,
      recoveryPrice: mhGoods.recoveryPrice,
      goodsType: mhGoods.goodsType,
    })
    .from(mhGoods)
    .where(sql`${mhGoods.goodsId} IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})`)
  if (!goodsRows.length) throw new BoxActivityRewardError('活動獎勵發放失敗')

  const goodsById = new Map(goodsRows.map(g => [Number(g.goodsId), g]))
  const enriched = rewardList
    .map(r => {
      const g = goodsById.get(Number(r.rewardValue))
      if (!g) return null
      return { ...r, goods: g }
    })
    .filter((r): r is RewardRow & { goods: typeof goodsRows[0] } => r != null)

  const byLevel = new Map(enriched.map(r => [Number(r.rewardCondition), r]))
  const bagRows: Array<typeof mhPrizeBag.$inferInsert> = []
  const recordData: Array<typeof mhBoxActivityRecord.$inferInsert> = []

  for (const val of siftData) {
    const cfg = byLevel.get(Number(val.level))
    if (!cfg) continue
    if (!takeDailySlot(rewardNumArr, val.level, Number(cfg.maxRewardNum))) continue

    bagRows.push({
      uid: val.uid,
      orderId: val.order_id,
      goodsId: cfg.goods.goodsId,
      price: cfg.goods.price,
      costPrice: cfg.goods.costPrice,
      recoveryPrice: cfg.goods.recoveryPrice,
      sourceId: SOURCE_BOX_ACTIVITY,
      actionStatus: Number(cfg.goods.goodsType) === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
      customData: JSON.stringify({ boundless_id: val.boundless_id, box_activity_id: cfg.boxActivityId }),
      createTime: now,
    })
    recordData.push({
      uid,
      orderId: val.order_id,
      sonOrderId: val.son_order_id,
      boxActivityId: cfg.boxActivityId,
      boxType: cfg.boxType,
      rewardType: cfg.rewardType,
      masterId: val.boundless_id,
      rewardCondition: val.level,
      rewardValue: Number(cfg.goods.goodsId),
      createTime: now,
    })
  }

  if (!recordData.length) return
  await tx.insert(mhPrizeBag).values(bagRows)
  await tx.insert(mhBoxActivityRecord).values(recordData)
  const costSum = bagRows.reduce((s, r) => s + Number(r.costPrice ?? 0), 0)
  await setUserProfit(tx, uid, costSum)
}

async function sendBoundlessCoupon(
  tx: Tx,
  uid: number,
  rewardList: RewardRow[],
  siftData: BoxActivitySiftItem[],
  rewardNumArr: Record<number, { reward_num: number }>,
  now: Date,
): Promise<void> {
  if (!rewardList.length || !siftData.length) throw new BoxActivityRewardError('活動獎勵發放失敗')

  const couponIds = [...new Set(rewardList.map(r => Number(r.rewardValue)).filter(id => id > 0))]
  if (!couponIds.length) throw new BoxActivityRewardError('活動獎勵發放失敗')
  const couponRows = await tx
    .select({
      couponId: mhCoupon.couponId,
      expireType: mhCoupon.expireType,
      expireDay: mhCoupon.expireDay,
    })
    .from(mhCoupon)
    .where(sql`${mhCoupon.couponId} IN (${sql.join(couponIds.map(id => sql`${id}`), sql`, `)})`)
  if (!couponRows.length) throw new BoxActivityRewardError('活動獎勵發放失敗')

  const couponById = new Map(couponRows.map(c => [Number(c.couponId), c]))
  const enriched = rewardList
    .map(r => {
      const c = couponById.get(Number(r.rewardValue))
      if (!c) return null
      return { ...r, coupon: c }
    })
    .filter((r): r is RewardRow & { coupon: typeof couponRows[0] } => r != null)

  const byLevel = new Map(enriched.map(r => [Number(r.rewardCondition), r]))
  const recordData: Array<typeof mhBoxActivityRecord.$inferInsert> = []
  const yesterdayEnd = getHongKongYesterdayEndUnix()

  for (const val of siftData) {
    const cfg = byLevel.get(Number(val.level))
    if (!cfg) continue
    if (!takeDailySlot(rewardNumArr, val.level, Number(cfg.maxRewardNum))) continue

    const expireTime = Number(cfg.coupon.expireType) === EXPIRE_TYPE_DAY
      ? yesterdayEnd + Number(cfg.coupon.expireDay) * 86400
      : 0
    const grantNum = Math.max(1, Number(cfg.num) || 1)
    for (let i = 0; i < grantNum; i++) {
      const [uc] = await tx.insert(mhUserCoupons).values({
        uid: val.uid,
        couponId: cfg.coupon.couponId,
        expireTime,
        sourceId: SOURCE_ID_BOX_ACTIVITY,
        createTime: now,
      }).returning({ id: mhUserCoupons.userCouponId })
      if (!uc) throw new BoxActivityRewardError('活動獎勵發放失敗')
      await tx.insert(mhUserCouponsSourceRecord).values({
        userCouponId: uc.id,
        sendUid: 0,
        receiveUid: val.uid,
        couponId: cfg.coupon.couponId,
        sourceId: SOURCE_ID_BOX_ACTIVITY,
        introduce: `营销活动发放, 活动ID${cfg.boxActivityId}`, // 对齐旧 PHP 入库文案
        createTime: now,
      })
    }

    recordData.push({
      uid,
      orderId: val.order_id,
      sonOrderId: val.son_order_id,
      boxActivityId: cfg.boxActivityId,
      boxType: cfg.boxType,
      rewardType: cfg.rewardType,
      masterId: val.boundless_id,
      rewardCondition: val.level,
      rewardValue: Number(cfg.coupon.couponId),
      num: grantNum,
      createTime: now,
    })
  }

  if (!recordData.length) return
  await tx.insert(mhBoxActivityRecord).values(recordData)
}

async function sendBoundlessGuarantee(
  tx: Tx,
  uid: number,
  orderData: { orderId: number, masterId: number, num: number },
  rewardList: RewardRow[],
  siftData: BoxActivitySiftItem[],
  rewardNum: number,
  now: Date,
): Promise<void> {
  if (!rewardList.length || !siftData.length) throw new BoxActivityRewardError('活動獎勵發放失敗')
  const reward = rewardList[0]!
  if (Number(reward.maxRewardNum) > 0 && rewardNum >= Number(reward.maxRewardNum)) return

  const [lastRec] = await tx
    .select({ sonOrderId: mhBoxActivityRecord.sonOrderId })
    .from(mhBoxActivityRecord)
    .where(and(
      eq(mhBoxActivityRecord.uid, uid),
      eq(mhBoxActivityRecord.boxActivityId, reward.boxActivityId),
      eq(mhBoxActivityRecord.masterId, orderData.masterId),
    ))
    .orderBy(desc(mhBoxActivityRecord.boxActivityRecordId))
    .limit(1)
  const sonOrderId = Number(lastRec?.sonOrderId ?? 0)
  const firstSonId = Number(siftData[0]!.son_order_id)
  const rewardCondition = Number(reward.rewardCondition)
  const releaseTs = reward.releaseTime
    ? toHongKongTimestamp(reward.releaseTime)
    : toHongKongTimestamp(new Date(0))

  // 对齐旧 sendBoundlessGuarantee：本单首抽之前、上架后、未出更高等级的连续抽数
  const rows = await tx.execute(sql`
    SELECT count(1)::int AS progress
    FROM mh_boundless_order
    WHERE uid = ${uid}
      AND boundless_id = ${orderData.masterId}
      AND create_time >= ${releaseTs}::timestamptz
      AND boundless_order_id < ${firstSonId}
      AND boundless_order_id > COALESCE((
        SELECT bo.boundless_order_id
        FROM mh_boundless_order AS bo
        INNER JOIN mh_boundless_prize AS bp ON bo.boundless_prize_id = bp.boundless_prize_id
        WHERE bo.uid = ${uid}
          AND bo.boundless_id = ${orderData.masterId}
          AND bp.level > ${rewardCondition}
          AND bo.boundless_order_id > ${sonOrderId}
          AND bo.boundless_order_id < ${firstSonId}
        ORDER BY bo.boundless_order_id DESC
        LIMIT 1
      ), ${sonOrderId})
  `)
  let progress = Number((rows.rows[0] as { progress?: number | string } | undefined)?.progress ?? 0)

  if (progress + Number(orderData.num) < Number(reward.coherentNum)) return

  const [goodsData] = await tx
    .select({
      goodsId: mhGoods.goodsId,
      price: mhGoods.price,
      costPrice: mhGoods.costPrice,
      recoveryPrice: mhGoods.recoveryPrice,
      goodsType: mhGoods.goodsType,
    })
    .from(mhGoods)
    .where(eq(mhGoods.goodsId, Number(reward.rewardValue)))
    .limit(1)
  if (!goodsData) throw new BoxActivityRewardError('活動獎勵發放失敗')

  for (const val of siftData) {
    if (Number(val.level) <= rewardCondition) {
      progress++
    } else {
      break // 一次下单如果存在多次保底跳过
    }

    if (progress >= Number(reward.coherentNum)) {
      await tx.insert(mhPrizeBag).values({
        uid,
        orderId: orderData.orderId,
        goodsId: goodsData.goodsId,
        price: goodsData.price,
        costPrice: goodsData.costPrice,
        recoveryPrice: goodsData.recoveryPrice,
        sourceId: SOURCE_GUARANTEE,
        actionStatus: Number(goodsData.goodsType) === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
        customData: JSON.stringify({ boundless_id: orderData.masterId, box_activity_id: reward.boxActivityId }),
        createTime: now,
      })
      await tx.insert(mhBoxActivityRecord).values({
        uid,
        orderId: orderData.orderId,
        sonOrderId: val.son_order_id,
        boxActivityId: reward.boxActivityId,
        boxType: reward.boxType,
        rewardType: reward.rewardType,
        masterId: orderData.masterId,
        rewardCondition: reward.rewardCondition,
        rewardValue: Number(goodsData.goodsId),
        createTime: now,
      })
      await setUserProfit(tx, uid, Number(goodsData.costPrice))
      break
    }
  }
}

// 对齐 BoxActivityService::sendBoxActivityReward（无限赏 / 大富翁抽无限池）
export async function sendBoundlessBoxActivityReward(
  tx: Tx,
  uid: number,
  orderData: { orderId: number, masterId: number, num: number },
  siftData: BoxActivitySiftItem[],
): Promise<void> {
  const bindActivity = await getBoxBindActivity(tx, orderData.masterId, BOX_TYPE_BOUNDLESS)
  if (!bindActivity) return

  const rewardList = await getRewardData(tx, bindActivity.boxActivityId)
  if (!rewardList.length) return

  const now = getHongKongNow()
  const rewardType = Number(bindActivity.rewardType)

  if (rewardType === REWARD_TYPE_GUARANTEE) {
    const rewardNum = await getTodayRewardNum(tx, uid, bindActivity.boxActivityId, orderData.masterId)
    await sendBoundlessGuarantee(tx, uid, orderData, rewardList, siftData, rewardNum, now)
    return
  }

  const rewardNumArr = await getTodayRewardNumByCondition(tx, uid, bindActivity.boxActivityId, orderData.masterId)
  switch (rewardType) {
    case REWARD_TYPE_PERCENTAGE:
      await sendBoundlessPercentage(tx, uid, bindActivity, rewardList, siftData, rewardNumArr, now)
      return
    case REWARD_TYPE_INTEGRAL:
      await sendBoundlessIntegral(tx, uid, bindActivity, rewardList, siftData, rewardNumArr, now)
      return
    case REWARD_TYPE_GOODS:
      await sendBoundlessGoods(tx, uid, rewardList, siftData, rewardNumArr, now)
      return
    case REWARD_TYPE_COUPON:
      await sendBoundlessCoupon(tx, uid, rewardList, siftData, rewardNumArr, now)
      return
    default:
      return
  }
}

async function sendStagesPercentage(
  tx: Tx,
  uid: number,
  bindActivity: BindActivity,
  rewardList: RewardRow[],
  siftData: StagesBoxActivitySiftItem[],
  rewardNum: number,
  now: Date,
): Promise<void> {
  if (!rewardList.length || !siftData.length) throw new BoxActivityRewardError()
  const reward = rewardList[0]!
  let integral = 0
  let used = rewardNum
  const recordData: Array<typeof mhBoxActivityRecord.$inferInsert> = []

  for (const val of siftData) {
    const num = calcPercentageFen(val.recovery_price, reward.rewardValue)
    if (num < 100) continue
    if (Number(reward.maxRewardNum) > 0) {
      if (used >= Number(reward.maxRewardNum)) continue
      used++
    }
    integral += num
    recordData.push({
      uid,
      orderId: val.order_id,
      sonOrderId: val.son_order_id,
      boxActivityId: reward.boxActivityId,
      boxType: reward.boxType,
      rewardType: reward.rewardType,
      rewardCoinType: reward.rewardCoinType,
      masterId: val.stages_id,
      rewardCondition: val.stages_barrier_id,
      rewardValue: num,
      createTime: now,
    })
  }

  if (!recordData.length) return
  await creditIntegralOrBoxCoin(tx, uid, bindActivity.rewardCoinType, integral, now)
  await tx.insert(mhBoxActivityRecord).values(recordData)
}

async function sendStagesIntegral(
  tx: Tx,
  uid: number,
  bindActivity: BindActivity,
  rewardList: RewardRow[],
  siftData: StagesBoxActivitySiftItem[],
  rewardNum: number,
  now: Date,
): Promise<void> {
  if (!rewardList.length || !siftData.length) throw new BoxActivityRewardError()
  const reward = rewardList[0]!
  let integral = 0
  let used = rewardNum
  const recordData: Array<typeof mhBoxActivityRecord.$inferInsert> = []

  for (const val of siftData) {
    const num = yuanToFen(reward.rewardValue)
    if (num < 100) continue
    if (Number(reward.maxRewardNum) > 0) {
      if (used >= Number(reward.maxRewardNum)) continue
      used++
    }
    integral += num
    recordData.push({
      uid,
      orderId: val.order_id,
      sonOrderId: val.son_order_id,
      boxActivityId: reward.boxActivityId,
      boxType: reward.boxType,
      rewardType: reward.rewardType,
      rewardCoinType: reward.rewardCoinType,
      masterId: val.stages_id,
      rewardCondition: val.stages_barrier_id,
      rewardValue: num,
      createTime: now,
    })
  }

  if (!recordData.length) return
  await creditIntegralOrBoxCoin(tx, uid, bindActivity.rewardCoinType, integral, now)
  await tx.insert(mhBoxActivityRecord).values(recordData)
}

async function sendStagesGoods(
  tx: Tx,
  uid: number,
  rewardList: RewardRow[],
  siftData: StagesBoxActivitySiftItem[],
  rewardNum: number,
  now: Date,
): Promise<void> {
  if (!rewardList.length || !siftData.length) throw new BoxActivityRewardError()
  const reward = rewardList[0]!
  const [goodsData] = await tx
    .select({
      goodsId: mhGoods.goodsId,
      price: mhGoods.price,
      costPrice: mhGoods.costPrice,
      recoveryPrice: mhGoods.recoveryPrice,
      goodsType: mhGoods.goodsType,
    })
    .from(mhGoods)
    .where(eq(mhGoods.goodsId, Number(reward.rewardValue)))
    .limit(1)
  if (!goodsData) throw new BoxActivityRewardError()

  let used = rewardNum
  const bagRows: Array<typeof mhPrizeBag.$inferInsert> = []
  const recordData: Array<typeof mhBoxActivityRecord.$inferInsert> = []

  for (const val of siftData) {
    if (Number(reward.maxRewardNum) > 0) {
      if (used >= Number(reward.maxRewardNum)) continue
      used++
    }
    bagRows.push({
      uid: val.uid,
      orderId: val.order_id,
      goodsId: goodsData.goodsId,
      price: goodsData.price,
      costPrice: goodsData.costPrice,
      recoveryPrice: goodsData.recoveryPrice,
      sourceId: SOURCE_BOX_ACTIVITY,
      actionStatus: Number(goodsData.goodsType) === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
      customData: JSON.stringify({
        stages_id: val.stages_id,
        stages_barrier_id: val.stages_barrier_id,
        barrier_num: val.barrier_num,
      }),
      createTime: now,
    })
    recordData.push({
      uid,
      orderId: val.order_id,
      sonOrderId: val.son_order_id,
      boxActivityId: reward.boxActivityId,
      boxType: reward.boxType,
      rewardType: reward.rewardType,
      masterId: val.stages_id,
      rewardCondition: val.stages_barrier_id,
      rewardValue: Number(goodsData.goodsId),
      createTime: now,
    })
  }

  if (!recordData.length) return
  await tx.insert(mhPrizeBag).values(bagRows)
  await tx.insert(mhBoxActivityRecord).values(recordData)
  const costSum = bagRows.reduce((s, r) => s + Number(r.costPrice ?? 0), 0)
  await setUserProfit(tx, uid, costSum)
}

async function sendStagesCoupon(
  tx: Tx,
  uid: number,
  rewardList: RewardRow[],
  siftData: StagesBoxActivitySiftItem[],
  rewardNum: number,
  now: Date,
): Promise<void> {
  if (!rewardList.length || !siftData.length) throw new BoxActivityRewardError()
  const reward = rewardList[0]!
  const [couponData] = await tx
    .select({
      couponId: mhCoupon.couponId,
      expireType: mhCoupon.expireType,
      expireDay: mhCoupon.expireDay,
    })
    .from(mhCoupon)
    .where(eq(mhCoupon.couponId, Number(reward.rewardValue)))
    .limit(1)
  if (!couponData) throw new BoxActivityRewardError()

  const expireTime = Number(couponData.expireType) === EXPIRE_TYPE_DAY
    ? getHongKongYesterdayEndUnix() + Number(couponData.expireDay) * 86400
    : 0
  const grantNum = Math.max(1, Number(reward.num) || 1)
  let used = rewardNum
  const recordData: Array<typeof mhBoxActivityRecord.$inferInsert> = []

  for (const val of siftData) {
    if (Number(reward.maxRewardNum) > 0) {
      if (used >= Number(reward.maxRewardNum)) continue
      used++
    }
    for (let i = 0; i < grantNum; i++) {
      const [uc] = await tx.insert(mhUserCoupons).values({
        uid: val.uid,
        couponId: couponData.couponId,
        expireTime,
        sourceId: SOURCE_ID_BOX_ACTIVITY,
        createTime: now,
      }).returning({ id: mhUserCoupons.userCouponId })
      if (!uc) throw new BoxActivityRewardError()
      await tx.insert(mhUserCouponsSourceRecord).values({
        userCouponId: uc.id,
        sendUid: 0,
        receiveUid: val.uid,
        couponId: couponData.couponId,
        sourceId: SOURCE_ID_BOX_ACTIVITY,
        introduce: `营销活动发放, 活动ID${reward.boxActivityId}`, // 对齐旧 PHP 入库文案
        createTime: now,
      })
    }
    recordData.push({
      uid,
      orderId: val.order_id,
      sonOrderId: val.son_order_id,
      boxActivityId: reward.boxActivityId,
      boxType: reward.boxType,
      rewardType: reward.rewardType,
      masterId: val.stages_id,
      rewardCondition: val.stages_barrier_id,
      rewardValue: Number(couponData.couponId),
      num: grantNum,
      createTime: now,
    })
  }

  if (!recordData.length) return
  await tx.insert(mhBoxActivityRecord).values(recordData)
}

// 对齐 BoxActivityService 闯关分支（无保底 type=5）
export async function sendStagesBoxActivityReward(
  tx: Tx,
  uid: number,
  orderData: { orderId: number, masterId: number },
  siftData: StagesBoxActivitySiftItem[],
): Promise<void> {
  const bindActivity = await getBoxBindActivity(tx, orderData.masterId, BOX_TYPE_STAGES)
  if (!bindActivity) return

  const rewardList = await getRewardData(tx, bindActivity.boxActivityId)
  if (!rewardList.length) return

  const now = getHongKongNow()
  const rewardNum = await getTodayRewardNum(tx, uid, bindActivity.boxActivityId, orderData.masterId)
  const rewardType = Number(bindActivity.rewardType)

  switch (rewardType) {
    case REWARD_TYPE_PERCENTAGE:
      await sendStagesPercentage(tx, uid, bindActivity, rewardList, siftData, rewardNum, now)
      return
    case REWARD_TYPE_INTEGRAL:
      await sendStagesIntegral(tx, uid, bindActivity, rewardList, siftData, rewardNum, now)
      return
    case REWARD_TYPE_GOODS:
      await sendStagesGoods(tx, uid, rewardList, siftData, rewardNum, now)
      return
    case REWARD_TYPE_COUPON:
      await sendStagesCoupon(tx, uid, rewardList, siftData, rewardNum, now)
      return
    default:
      return
  }
}
