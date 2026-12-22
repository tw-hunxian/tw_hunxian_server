import 'server-only'
import { and, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhPointsLog,
  mhTaskRewardReceiveLog,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
  mhVipDailyReward,
} from '@/db/schema'
import { fenToYuan } from '@/lib/client/format'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import {
  dbTimestampGte,
  dbTimestampLte,
  getHongKongDateString,
  getHongKongNow,
} from '@/lib/common/hong-kong-time'

export class VipDailyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VipDailyError'
  }
}

const STATUS_NORMAL = 0
const SOURCE_VIP_EVERYDAY = 4
const REWARD_POINTS = 0
const REWARD_COUPONS = 2
const POINTS_SRC_VIP_DAILY = 20
const TYPE_ADD = 1
const COUPON_SRC_VIP_EVERYDAY = 11
const EXPIRE_TYPE_DAY = 1

async function withUserLock<T>(uid: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (!locked) throw new VipDailyError('操作過於頻繁,請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
}

async function isDailyReceived(uid: number, vipDailyRewardId: number, start: string, end: string) {
  const [row] = await db
    .select({ id: mhTaskRewardReceiveLog.taskReceiveLogId })
    .from(mhTaskRewardReceiveLog)
    .where(and(
      eq(mhTaskRewardReceiveLog.uid, uid),
      eq(mhTaskRewardReceiveLog.sourceId, SOURCE_VIP_EVERYDAY),
      eq(mhTaskRewardReceiveLog.taskId, vipDailyRewardId),
      dbTimestampGte(mhTaskRewardReceiveLog.createTime, start),
      dbTimestampLte(mhTaskRewardReceiveLog.createTime, end),
    ))
    .limit(1)
  return Boolean(row)
}

export async function getDailyRewardList(uid: number, vipLevel: number) {
  const today = getHongKongDateString()
  const start = `${today}T00:00:00+08:00`
  const end = `${today}T23:59:59+08:00`

  const rows = await db
    .select({
      vipDailyRewardId: mhVipDailyReward.vipDailyRewardId,
      rewardType: mhVipDailyReward.rewardType,
      rewardValue: mhVipDailyReward.rewardValue,
      num: mhVipDailyReward.num,
    })
    .from(mhVipDailyReward)
    .where(and(
      eq(mhVipDailyReward.vipLevel, vipLevel),
      eq(mhVipDailyReward.status, STATUS_NORMAL),
    ))

  const list: Array<Record<string, unknown>> = []
  for (const val of rows) {
    if (val.rewardType === REWARD_POINTS && !(val.rewardValue > 0)) continue

    const received = await isDailyReceived(uid, val.vipDailyRewardId, start, end)
    const item: Record<string, unknown> = {
      vip_daily_reward_id: val.vipDailyRewardId,
      reward_type: val.rewardType,
      reward_value: val.rewardValue,
      num: val.num,
      receive_status: received ? 1 : 0,
    }

    if (val.rewardType === REWARD_POINTS) {
      item.reward_value = fenToYuan(val.rewardValue)
    }
    else if (val.rewardType === REWARD_COUPONS) {
      const [coupon] = await db
        .select({
          name: mhCoupon.name,
          attrType: mhCoupon.attrType,
          attrValue: mhCoupon.attrValue,
          minPrice: mhCoupon.minPrice,
          expireType: mhCoupon.expireType,
          expireDay: mhCoupon.expireDay,
        })
        .from(mhCoupon)
        .where(eq(mhCoupon.couponId, val.rewardValue))
        .limit(1)
      if (coupon) {
        item.name = coupon.name
        item.attr_type = coupon.attrType
        item.attr_value = coupon.attrType === 1 ? fenToYuan(coupon.attrValue) : coupon.attrValue
        item.min_price = fenToYuan(coupon.minPrice)
        item.expire_type = coupon.expireType
        item.expire_day = coupon.expireDay
      }
    }
    list.push(item)
  }
  return list
}

export async function receiveSingleDailyReward(uid: number, vipDailyRewardId: number) {
  const [rewardData] = await db
    .select()
    .from(mhVipDailyReward)
    .where(and(
      eq(mhVipDailyReward.vipDailyRewardId, vipDailyRewardId),
      eq(mhVipDailyReward.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!rewardData) throw new VipDailyError('未找到可領取獎勵')

  return withUserLock(uid, async () => {
    const [user] = await db
      .select({
        uid: mhUser.uid,
        points: mhUser.points,
        vipLevel: mhUser.vipLevel,
      })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user) throw new VipDailyError('用戶不存在')
    if (rewardData.vipLevel !== user.vipLevel) throw new VipDailyError('系統錯誤')

    const today = getHongKongDateString()
    const start = `${today}T00:00:00+08:00`
    const end = `${today}T23:59:59+08:00`
    if (await isDailyReceived(uid, vipDailyRewardId, start, end)) {
      throw new VipDailyError('今日獎勵已領取')
    }

    const now = getHongKongNow()
    await db.transaction(async (tx) => {
      if (rewardData.rewardType === REWARD_POINTS && rewardData.rewardValue > 0) {
        const updated = await tx
          .update(mhUser)
          .set({ points: sql`${mhUser.points} + ${rewardData.rewardValue}` }) // mh_user 无 update_time
          .where(and(eq(mhUser.uid, uid), eq(mhUser.points, user.points)))
          .returning({ uid: mhUser.uid })
        if (!updated.length) throw new VipDailyError('積分發放失敗')

        await tx.insert(mhPointsLog).values({
          uid,
          type: TYPE_ADD,
          before: user.points,
          num: rewardData.rewardValue,
          after: user.points + rewardData.rewardValue,
          introduce: 'VIP每日獎勵',
          sourceId: POINTS_SRC_VIP_DAILY,
          createTime: now,
        })
        await tx.insert(mhTaskRewardReceiveLog).values({
          uid,
          taskId: vipDailyRewardId,
          sourceId: SOURCE_VIP_EVERYDAY,
          value: rewardData.vipLevel,
          rewardType: REWARD_POINTS,
          rewardValue: rewardData.rewardValue,
          num: 1,
          createTime: now,
        })
      }
      else if (rewardData.rewardType === REWARD_COUPONS) {
        const [coupon] = await tx.select().from(mhCoupon).where(eq(mhCoupon.couponId, rewardData.rewardValue)).limit(1)
        if (!coupon) throw new VipDailyError('優惠券不存在')
        let expireTime = 0
        if (coupon.expireType === EXPIRE_TYPE_DAY) {
          const yesterdayEnd = Date.parse(`${today}T00:00:00+08:00`) - 1000
          expireTime = Math.floor(yesterdayEnd / 1000) + coupon.expireDay * 86400
        }
        for (let i = 0; i < rewardData.num; i++) {
          const [uc] = await tx.insert(mhUserCoupons).values({
            uid,
            couponId: coupon.couponId,
            expireTime,
            sourceId: COUPON_SRC_VIP_EVERYDAY,
            status: 0,
            createTime: now,
          }).returning({ id: mhUserCoupons.userCouponId })
          if (!uc) throw new VipDailyError('優惠券發放失敗')
          await tx.insert(mhUserCouponsSourceRecord).values({
            userCouponId: uc.id,
            sendUid: 0,
            receiveUid: uid,
            couponId: coupon.couponId,
            sourceId: COUPON_SRC_VIP_EVERYDAY,
            introduce: ` VIP每日奖励ID：${vipDailyRewardId}`,
            createTime: now,
          })
        }
        await tx.insert(mhTaskRewardReceiveLog).values({
          uid,
          taskId: vipDailyRewardId,
          sourceId: SOURCE_VIP_EVERYDAY,
          value: rewardData.vipLevel,
          rewardType: REWARD_COUPONS,
          rewardValue: rewardData.rewardValue,
          num: rewardData.num,
          createTime: now,
        })
      }
    })
    return null
  })
}
