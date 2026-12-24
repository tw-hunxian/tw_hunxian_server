import 'server-only'
import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhCouponRedemptionCode,
  mhCouponRedemptionRecord,
  mhInviteCodeCoupons,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
} from '@/db/schema'
import { getHongKongNow, getHongKongYesterdayEndUnix } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const USER_INVITE_CODE_LENGTH = 6
const COMMON_USER = 0
const STATUS_NORMAL = 0
const SOURCE_ID_INVITE_CODE = 4 // UserCouponsModel::SOURCE_ID_INVITE_CODE
const SOURCE_ID_REDEMPTION = 16 // UserCouponsModel::SOURCE_ID_REDEMPTION
const EXPIRE_TYPE_DAY = 1 // CouponModel::EXPIRE_TYPE_DAY

export class BindInviteCodeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BindInviteCodeError'
  }
}

async function inviteCodeCoupons(uid: number, inviteCode: string, now: Date) {
  const inviteRows = await db
    .select()
    .from(mhInviteCodeCoupons)
    .where(eq(mhInviteCodeCoupons.inviteCode, inviteCode))

  if (inviteRows.length === 0) return [] as Array<{
    uid: number
    couponId: number
    expireTime: number
    sourceId: number
    createTime: Date
  }>

  const couponDataById = new Map(inviteRows.map(r => [Number(r.couponId), r]))
  const couponIds = inviteRows.map(r => Number(r.couponId))
  const couponsList = await db
    .select()
    .from(mhCoupon)
    .where(and(inArray(mhCoupon.couponId, couponIds), eq(mhCoupon.status, STATUS_NORMAL)))

  const yesterdayEnd = getHongKongYesterdayEndUnix()
  const data: Array<{
    uid: number
    couponId: number
    expireTime: number
    sourceId: number
    createTime: Date
  }> = []

  for (const coupon of couponsList) {
    const cfg = couponDataById.get(Number(coupon.couponId))
    if (!cfg) continue
    const expireTime = Number(coupon.expireType) === EXPIRE_TYPE_DAY
      ? yesterdayEnd + Number(coupon.expireDay) * 86400
      : 0
    const num = Number(cfg.num)
    for (let i = 1; i <= num; i++) {
      data.push({
        uid,
        couponId: Number(coupon.couponId),
        expireTime,
        sourceId: SOURCE_ID_INVITE_CODE,
        createTime: now,
      })
    }
  }
  return data
}

// 兑换码兑换优惠券（对齐 UserController::redemptionCoupon）
async function redemptionCoupon(uid: number, redemptionCode: string) {
  const [couponData] = await db
    .select({
      couponId: mhCoupon.couponId,
      expireType: mhCoupon.expireType,
      expireDay: mhCoupon.expireDay,
    })
    .from(mhCoupon)
    .leftJoin(
      mhCouponRedemptionCode,
      and(
        eq(mhCouponRedemptionCode.couponId, mhCoupon.couponId),
        eq(mhCouponRedemptionCode.status, STATUS_NORMAL),
      ),
    )
    .where(eq(mhCouponRedemptionCode.redemptionCode, redemptionCode))
    .limit(1)

  if (!couponData) throw new BindInviteCodeError('兌換失敗，兌換碼錯誤')

  const [existed] = await db
    .select({ id: mhCouponRedemptionRecord.couponRedemptionRecordId })
    .from(mhCouponRedemptionRecord)
    .where(and(
      eq(mhCouponRedemptionRecord.uid, uid),
      eq(mhCouponRedemptionRecord.couponId, Number(couponData.couponId)),
    ))
    .limit(1)
  if (existed) throw new BindInviteCodeError('已領取過此福利')

  try {
    const now = getHongKongNow()
    const yesterdayEnd = getHongKongYesterdayEndUnix()
    const expireTime = Number(couponData.expireType) === EXPIRE_TYPE_DAY
      ? yesterdayEnd + Number(couponData.expireDay) * 86400
      : 0

    await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(mhUserCoupons)
        .values({
          uid,
          couponId: Number(couponData.couponId),
          expireTime,
          sourceId: SOURCE_ID_REDEMPTION,
          createTime: now,
        })
        .returning({ userCouponId: mhUserCoupons.userCouponId })
      if (!inserted) throw new BindInviteCodeError('優惠券發放失敗')

      // 介绍文案对齐旧 PHP introduce，入库非 UI
      await tx.insert(mhUserCouponsSourceRecord).values({
        userCouponId: inserted.userCouponId,
        sendUid: 0,
        receiveUid: uid,
        couponId: Number(couponData.couponId),
        sourceId: SOURCE_ID_REDEMPTION,
        introduce: `兑换码【${redemptionCode}】兑换`,
        createTime: now,
      })

      await tx.insert(mhCouponRedemptionRecord).values({
        uid,
        couponId: Number(couponData.couponId),
        redemptionCode,
        createTime: now,
      })
    })
  }
  catch (error) {
    if (error instanceof BindInviteCodeError) throw error
    console.error('[bindInviteCode/redemptionCoupon]', error)
    throw new BindInviteCodeError('系統繁忙,請稍後重試')
  }
}

// POST /user/bindInviteCode — length===6 走邀请码，否则兑换码
export async function bindInviteCode(uid: number, inviteCode: string) {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (!locked) throw new BindInviteCodeError('操作頻繁，請稍後重試')

  try {
    if (inviteCode.length !== USER_INVITE_CODE_LENGTH) {
      await redemptionCoupon(uid, inviteCode)
      return null
    }

    const [self] = await db
      .select({
        uid: mhUser.uid,
        pid: mhUser.pid,
        userIdentity: mhUser.userIdentity,
      })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!self) throw new BindInviteCodeError('系統繁忙,請稍後重試')
    if (Number(self.userIdentity) !== COMMON_USER) {
      throw new BindInviteCodeError('非普通用戶不能領取該福利')
    }

    const [parentUser] = await db
      .select({
        uid: mhUser.uid,
        nickname: mhUser.nickname,
        code: mhUser.code,
        userIdentity: mhUser.userIdentity,
      })
      .from(mhUser)
      .where(eq(mhUser.inviteCode, inviteCode))
      .limit(1)
    if (!parentUser || Number(parentUser.userIdentity) <= 0) {
      throw new BindInviteCodeError('兌換失敗，兌換碼錯誤')
    }

    try {
      if (Number(self.pid) > 0) throw new BindInviteCodeError('已領取過此福利')

      const now = getHongKongNow()
      const couponRows = await inviteCodeCoupons(uid, inviteCode, now)

      await db.transaction(async (tx) => {
        if (couponRows.length > 0) {
          for (const row of couponRows) {
            const [inserted] = await tx
              .insert(mhUserCoupons)
              .values({
                uid: row.uid,
                couponId: row.couponId,
                expireTime: row.expireTime,
                sourceId: row.sourceId,
                createTime: row.createTime,
              })
              .returning({ userCouponId: mhUserCoupons.userCouponId })
            if (!inserted) throw new BindInviteCodeError('優惠券發放失敗')

            await tx.insert(mhUserCouponsSourceRecord).values({
              userCouponId: inserted.userCouponId,
              sendUid: Number(parentUser.uid),
              receiveUid: uid,
              couponId: row.couponId,
              sourceId: SOURCE_ID_INVITE_CODE,
              introduce: `用户ID：${parentUser.uid}，用户昵称：${parentUser.nickname}，用户CODE：${parentUser.code}`,
              createTime: now,
            })
          }
        }

        const [updated] = await tx
          .update(mhUser)
          .set({ pid: Number(parentUser.uid) })
          .where(eq(mhUser.uid, uid))
          .returning({ uid: mhUser.uid })
        if (!updated) throw new BindInviteCodeError('用戶pid更新失敗')
      })
    }
    catch (error) {
      if (error instanceof BindInviteCodeError) throw error
      console.error('[bindInviteCode]', error)
      throw new BindInviteCodeError('系統繁忙,請稍後重試')
    }

    return null
  }
  finally {
    await redis.del(lockKey)
  }
}
