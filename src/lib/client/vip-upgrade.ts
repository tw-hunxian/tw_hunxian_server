import 'server-only'
import { and, asc, eq, gte, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhGoods,
  mhPointsLog,
  mhPrizeBag,
  mhTaskRewardReceiveLog,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
  mhVipLevelReward,
  mhVipRule,
} from '@/db/schema'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { setUserProfit } from '@/lib/client/limited-side-effects'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import { getHongKongDateString, getHongKongNow } from '@/lib/common/hong-kong-time'

export class VipUpgradeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VipUpgradeError'
  }
}

const STATUS_NORMAL = 0
const REWARD_POINTS = 0
const REWARD_GOODS = 1
const REWARD_COUPONS = 2
const SOURCE_ID_VIP = 3 // TaskRewardReceiveLog::SOURCE_ID_VIP
const POINTS_SRC_UPGRADE_SUB = 15 // PointsLog::UPGRADE_VIP_SUB
const POINTS_SRC_LEVEL_REWARD = 16 // PointsLog::VIP_LEVEL_REWARD
const TYPE_ADD = 1
const TYPE_SUB = 2
const PRIZE_SRC_VIP_LEVEL = 17
const COUPON_SRC_VIP_LEVEL = 12
const GOODS_TYPE_BOX = 4
const ACTION_GOODSBOX = 7
const ACTION_NORMAL = 0
const EXPIRE_TYPE_DAY = 1

async function withUserLock<T>(uid: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (!locked) throw new VipUpgradeError('操作過於頻繁,請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
}

async function rewardDataHandle(
  rewards: Array<{
    vipLevelRewardId: number
    vipLevel: number
    rewardType: number
    rewardValue: number
    num: number
  }>,
  domain: string,
) {
  const list: Array<Record<string, unknown>> = []
  for (const reward of rewards) {
    if (reward.rewardType === REWARD_POINTS) {
      if (!(reward.rewardValue > 0)) continue
      list.push({
        vip_level_reward_id: reward.vipLevelRewardId,
        vip_level: reward.vipLevel,
        reward_type: reward.rewardType,
        reward_value: fenToYuan(reward.rewardValue),
        num: reward.num,
      })
      continue
    }
    if (reward.rewardType === REWARD_GOODS) {
      const [goods] = await db
        .select({
          name: mhGoods.name,
          coverPic: mhGoods.coverPic,
          price: mhGoods.price,
          costPrice: mhGoods.costPrice,
          recoveryPrice: mhGoods.recoveryPrice,
        })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, reward.rewardValue))
        .limit(1)
      list.push({
        vip_level_reward_id: reward.vipLevelRewardId,
        vip_level: reward.vipLevel,
        reward_type: reward.rewardType,
        reward_value: reward.rewardValue,
        num: reward.num,
        name: goods?.name ?? '',
        cover_pic: getFullPath(goods?.coverPic || '', domain),
        price: fenToYuan(Number(goods?.price ?? 0)),
        cost_price: fenToYuan(Number(goods?.costPrice ?? 0)),
        recovery_price: fenToYuan(Number(goods?.recoveryPrice ?? 0)),
      })
      continue
    }
    if (reward.rewardType === REWARD_COUPONS) {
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
        .where(eq(mhCoupon.couponId, reward.rewardValue))
        .limit(1)
      list.push({
        vip_level_reward_id: reward.vipLevelRewardId,
        vip_level: reward.vipLevel,
        reward_type: reward.rewardType,
        reward_value: reward.rewardValue,
        num: reward.num,
        name: coupon?.name ?? '',
        attr_type: coupon?.attrType ?? 0,
        attr_value: coupon?.attrType === 1 ? fenToYuan(Number(coupon.attrValue ?? 0)) : Number(coupon?.attrValue ?? 0),
        min_price: fenToYuan(Number(coupon?.minPrice ?? 0)),
        expire_type: coupon?.expireType ?? 0,
        expire_day: coupon?.expireDay ?? 0,
      })
    }
  }
  return list
}

// GET /vip/lists — 对齐 VipController::lists + VipService::listsHandle
export async function listVipUpgrade(uid: number, page: number, pageSize: number) {
  const [user] = await db
    .select({ vipLevel: mhUser.vipLevel, points: mhUser.points })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user) throw new VipUpgradeError('用戶不存在')

  const rows = await db
    .select({
      vipLevelId: mhVipRule.vipLevelId,
      vipLevel: mhVipRule.vipLevel,
      consumeLower: mhVipRule.consumeLower,
      icon: mhVipRule.icon,
    })
    .from(mhVipRule)
    .where(and(
      eq(mhVipRule.status, STATUS_NORMAL),
      gte(mhVipRule.vipLevel, 1),
    ))
    .orderBy(asc(mhVipRule.vipLevel))
    .offset(pageSize * (page - 1))
    .limit(pageSize)

  const domain = await getSourceDomainName()
  const list: Array<Record<string, unknown>> = []
  for (const val of rows) {
    let upgradeStatus = 0
    if (user.vipLevel >= val.vipLevel) upgradeStatus = 3
    else if (user.vipLevel + 1 === val.vipLevel) {
      upgradeStatus = user.points < val.consumeLower ? 2 : 1
    }

    const rewards = await db
      .select({
        vipLevelRewardId: mhVipLevelReward.vipLevelRewardId,
        vipLevel: mhVipLevelReward.vipLevel,
        rewardType: mhVipLevelReward.rewardType,
        rewardValue: mhVipLevelReward.rewardValue,
        num: mhVipLevelReward.num,
      })
      .from(mhVipLevelReward)
      .where(and(
        eq(mhVipLevelReward.vipLevel, val.vipLevel),
        eq(mhVipLevelReward.status, STATUS_NORMAL),
      ))

    list.push({
      vip_level_id: val.vipLevelId,
      vip_level: val.vipLevel,
      consume_lower: fenToYuan(val.consumeLower),
      icon: getFullPath(val.icon || '', domain),
      upgrade_status: upgradeStatus,
      level_reward: await rewardDataHandle(rewards, domain),
      daily_reward: [], // 升级页不展示每日奖励细节，与旧 lists 字段兼容
    })
  }

  return { total: list.length, list }
}

// POST /vip/upgrade — 对齐 VipController::upgrade
export async function upgradeVip(uid: number, vipLevelId: number) {
  const [rule] = await db
    .select({
      consumeLower: mhVipRule.consumeLower,
      vipLevel: mhVipRule.vipLevel,
    })
    .from(mhVipRule)
    .where(and(
      eq(mhVipRule.vipLevelId, vipLevelId),
      eq(mhVipRule.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!rule) throw new VipUpgradeError('未找到可升級等級')
  if (rule.consumeLower <= 0) throw new VipUpgradeError('系統錯誤')

  return withUserLock(uid, async () => {
    const [user] = await db
      .select({
        uid: mhUser.uid,
        points: mhUser.points,
        vipLevel: mhUser.vipLevel,
        userIdentity: mhUser.userIdentity,
      })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user) throw new VipUpgradeError('用戶不存在')
    if (user.vipLevel + 1 !== rule.vipLevel) {
      throw new VipUpgradeError(`請先升級到 VIP${user.vipLevel + 1}`)
    }
    if (user.points < rule.consumeLower) {
      throw new VipUpgradeError('積分餘額不足')
    }

    const now = getHongKongNow()
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(mhUser)
        .set({
          points: sql`${mhUser.points} - ${rule.consumeLower}`,
          vipLevel: rule.vipLevel,
        })
        .where(and(
          eq(mhUser.uid, uid),
          eq(mhUser.points, user.points),
          eq(mhUser.vipLevel, user.vipLevel),
          gte(mhUser.points, rule.consumeLower),
        ))
        .returning({ uid: mhUser.uid })
      if (!updated.length) throw new VipUpgradeError('積分扣除失敗')

      await tx.insert(mhPointsLog).values({
        uid,
        type: TYPE_SUB,
        before: user.points,
        num: rule.consumeLower,
        after: user.points - rule.consumeLower,
        introduce: '升級VIP扣除',
        sourceId: POINTS_SRC_UPGRADE_SUB,
        createTime: now,
      })
    })
    return null
  })
}

// POST /vip/receiveLevelReward — 对齐 VipController::receiveLevelReward
export async function receiveVipLevelReward(uid: number, vipLevel: number) {
  const [userSnap] = await db
    .select({ vipLevel: mhUser.vipLevel })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!userSnap) throw new VipUpgradeError('用戶不存在')
  if (vipLevel > userSnap.vipLevel) throw new VipUpgradeError('VIP等級不足')

  const rewardList = await db
    .select({
      vipLevelRewardId: mhVipLevelReward.vipLevelRewardId,
      vipLevel: mhVipLevelReward.vipLevel,
      rewardType: mhVipLevelReward.rewardType,
      rewardValue: mhVipLevelReward.rewardValue,
      num: mhVipLevelReward.num,
    })
    .from(mhVipLevelReward)
    .where(and(
      eq(mhVipLevelReward.vipLevel, vipLevel),
      eq(mhVipLevelReward.status, STATUS_NORMAL),
    ))
  if (!rewardList.length) throw new VipUpgradeError('未找到等級獎勵')

  return withUserLock(uid, async () => {
    const [done] = await db
      .select({ id: mhTaskRewardReceiveLog.taskReceiveLogId })
      .from(mhTaskRewardReceiveLog)
      .where(and(
        eq(mhTaskRewardReceiveLog.uid, uid),
        eq(mhTaskRewardReceiveLog.sourceId, SOURCE_ID_VIP),
        eq(mhTaskRewardReceiveLog.value, vipLevel),
      ))
      .limit(1)
    if (done) throw new VipUpgradeError('獎勵已領取')

    const [user] = await db
      .select({
        uid: mhUser.uid,
        points: mhUser.points,
        userIdentity: mhUser.userIdentity,
      })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user) throw new VipUpgradeError('用戶不存在')

    const now = getHongKongNow()
    const today = getHongKongDateString()
    const data: Array<Record<string, unknown>> = []
    let pointsCursor = user.points

    await db.transaction(async (tx) => {
      for (const val of rewardList) {
        if (val.rewardType === REWARD_POINTS && val.rewardValue > 0) {
          const updated = await tx
            .update(mhUser)
            .set({ points: sql`${mhUser.points} + ${val.rewardValue}` })
            .where(and(eq(mhUser.uid, uid), eq(mhUser.points, pointsCursor)))
            .returning({ uid: mhUser.uid })
          if (!updated.length) throw new VipUpgradeError('積分發放失敗')

          await tx.insert(mhPointsLog).values({
            uid,
            type: TYPE_ADD,
            before: pointsCursor,
            num: val.rewardValue,
            after: pointsCursor + val.rewardValue,
            introduce: 'VIP等級獎勵',
            sourceId: POINTS_SRC_LEVEL_REWARD,
            createTime: now,
          })
          await tx.insert(mhTaskRewardReceiveLog).values({
            uid,
            taskId: val.vipLevelRewardId,
            sourceId: SOURCE_ID_VIP,
            value: vipLevel,
            rewardType: REWARD_POINTS,
            rewardValue: val.rewardValue,
            num: 1,
            createTime: now,
          })
          pointsCursor += val.rewardValue
          data.push({
            reward_type: val.rewardType,
            reward_value: fenToYuan(val.rewardValue),
            num: val.num,
          })
        }
        else if (val.rewardType === REWARD_GOODS) {
          const [goods] = await tx
            .select({
              goodsId: mhGoods.goodsId,
              name: mhGoods.name,
              price: mhGoods.price,
              costPrice: mhGoods.costPrice,
              recoveryPrice: mhGoods.recoveryPrice,
              goodsType: mhGoods.goodsType,
            })
            .from(mhGoods)
            .where(eq(mhGoods.goodsId, val.rewardValue))
            .limit(1)
          if (!goods) throw new VipUpgradeError('商品不存在')

          const bags = []
          for (let i = 0; i < val.num; i++) {
            bags.push({
              uid,
              goodsId: goods.goodsId,
              price: Number(goods.price),
              costPrice: Number(goods.costPrice),
              recoveryPrice: Number(goods.recoveryPrice),
              sourceId: PRIZE_SRC_VIP_LEVEL,
              actionStatus: goods.goodsType === GOODS_TYPE_BOX ? ACTION_GOODSBOX : ACTION_NORMAL,
              customData: JSON.stringify({ vip_level_reward_id: val.vipLevelRewardId, vip_level: val.vipLevel }),
              createTime: now,
            })
          }
          if (bags.length) {
            await tx.insert(mhPrizeBag).values(bags)
            await tx.insert(mhTaskRewardReceiveLog).values({
              uid,
              taskId: val.vipLevelRewardId,
              sourceId: SOURCE_ID_VIP,
              value: vipLevel,
              rewardType: REWARD_GOODS,
              rewardValue: val.rewardValue,
              num: val.num,
              createTime: now,
            })
            await setUserProfit(tx, uid, Number(goods.costPrice) * val.num)
            data.push({
              reward_type: val.rewardType,
              reward_value: val.rewardValue,
              num: val.num,
              name: goods.name,
              price: fenToYuan(Number(goods.price)),
              cost_price: fenToYuan(Number(goods.costPrice)),
              recovery_price: fenToYuan(Number(goods.recoveryPrice)),
            })
          }
        }
        else if (val.rewardType === REWARD_COUPONS) {
          const [coupon] = await tx.select().from(mhCoupon).where(eq(mhCoupon.couponId, val.rewardValue)).limit(1)
          if (!coupon) throw new VipUpgradeError('優惠券不存在')
          let expireTime = 0
          if (coupon.expireType === EXPIRE_TYPE_DAY) {
            const yesterdayEnd = Date.parse(`${today}T00:00:00+08:00`) - 1000
            expireTime = Math.floor(yesterdayEnd / 1000) + coupon.expireDay * 86400
          }
          for (let i = 0; i < val.num; i++) {
            const [uc] = await tx.insert(mhUserCoupons).values({
              uid,
              couponId: coupon.couponId,
              expireTime,
              sourceId: COUPON_SRC_VIP_LEVEL,
              status: 0,
              createTime: now,
            }).returning({ id: mhUserCoupons.userCouponId })
            if (!uc) throw new VipUpgradeError('優惠券發放失敗')
            await tx.insert(mhUserCouponsSourceRecord).values({
              userCouponId: uc.id,
              sendUid: 0,
              receiveUid: uid,
              couponId: coupon.couponId,
              sourceId: COUPON_SRC_VIP_LEVEL,
              introduce: `会员等级奖励ID：${val.vipLevelRewardId}`,
              createTime: now,
            })
          }
          await tx.insert(mhTaskRewardReceiveLog).values({
            uid,
            taskId: val.vipLevelRewardId,
            sourceId: SOURCE_ID_VIP,
            value: vipLevel,
            rewardType: REWARD_COUPONS,
            rewardValue: val.rewardValue,
            num: val.num,
            createTime: now,
          })
          data.push({
            reward_type: val.rewardType,
            reward_value: val.rewardValue,
            num: val.num,
            name: coupon.name,
            attr_type: coupon.attrType,
            attr_value: coupon.attrType === 1 ? fenToYuan(coupon.attrValue) : coupon.attrValue,
            min_price: fenToYuan(coupon.minPrice),
            expire_type: coupon.expireType,
            expire_day: coupon.expireDay,
          })
        }
      }
    })

    return data
  })
}
