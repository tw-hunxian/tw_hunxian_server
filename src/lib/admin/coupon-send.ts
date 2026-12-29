import { and, asc, eq, gt, inArray } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhMessage,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
} from '@/db/schema'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { CouponAdminError } from '@/lib/admin/coupon-mutate'

const STATUS_NORMAL = 0
const SOURCE_ADMIN_SEND = 1
const EXPIRE_PERMANENT = 2
const MESSAGE_IS_ALL_YES = 1
const IS_RELEASE_SHOW = 1

// C 端站内信台湾繁体（对齐 backMessage.send_coupon_*）
const SEND_COUPON_TITLE = '系統贈送了您優惠券'

function sendCouponContent(couponName: string, couponNum: number) {
  return `${couponName} * ${couponNum}`
}

async function ensureRedis() {
  const redis = getRedis()
  if (redis.status === 'wait') await redis.connect().catch(() => undefined)
  return redis
}

function calcExpireTime(expireType: number, expireDay: number): number {
  if (expireType === EXPIRE_PERMANENT) return 0
  return Math.floor(Date.now() / 1000) + expireDay * 24 * 60 * 60
}

// 对齐 CouponController::sendCoupon
export async function sendCoupon(input: {
  couponId: number
  num: number
  uid: number
  remark: string
  adminId: number
  adminNickname: string
}): Promise<void> {
  const maxNum = 1000
  if (input.num > maxNum) throw new CouponAdminError(`单次最多发放${maxNum}张`)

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
    .where(and(eq(mhCoupon.couponId, input.couponId), eq(mhCoupon.status, STATUS_NORMAL)))
    .limit(1)
  if (!coupon) throw new CouponAdminError('数据不存在')

  const [user] = await db
    .select({ uid: mhUser.uid })
    .from(mhUser)
    .where(and(eq(mhUser.uid, input.uid), eq(mhUser.status, STATUS_NORMAL)))
    .limit(1)
  if (!user) throw new CouponAdminError('用户不存在')

  // 对齐 getAdminGlobalLockKey(uid) + block($key, 1)；sendCoupon 不主动 unlock
  const redis = await ensureRedis()
  const lockKey = buildRedisKey(`admin:submit:limit:${input.uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 1)
  else throw new CouponAdminError('操作频繁，请稍后重试')

  const expireTime = calcExpireTime(coupon.expireType, coupon.expireDay)
  const now = getHongKongNow()
  const introduce = `操作人ID：${input.adminId}，操作人昵称：${input.adminNickname}`

  try {
    await db.transaction(async (tx) => {
      for (let i = 0; i < input.num; i++) {
        const [uc] = await tx
          .insert(mhUserCoupons)
          .values({
            couponId: input.couponId,
            uid: input.uid,
            expireTime,
            sourceId: SOURCE_ADMIN_SEND,
            remark: input.remark,
            createTime: now,
          })
          .returning({ userCouponId: mhUserCoupons.userCouponId })
        if (!uc) throw new CouponAdminError('发放失败')

        const [rec] = await tx
          .insert(mhUserCouponsSourceRecord)
          .values({
            userCouponId: uc.userCouponId,
            sendUid: input.adminId,
            receiveUid: input.uid,
            couponId: input.couponId,
            sourceId: SOURCE_ADMIN_SEND,
            introduce,
            createTime: now,
          })
          .returning({ id: mhUserCouponsSourceRecord.userCouponsSourceRecordId })
        if (!rec) throw new CouponAdminError('记录添加失败')
      }

      const [msg] = await tx
        .insert(mhMessage)
        .values({
          title: SEND_COUPON_TITLE,
          content: sendCouponContent(coupon.name, input.num),
          isRelease: IS_RELEASE_SHOW,
          toUid: input.uid,
          isAll: 0,
          createTime: now,
        })
        .returning({ messageId: mhMessage.messageId })
      if (!msg) throw new CouponAdminError('消息添加失败')

      // socket rewardPop 未迁，跳过推送
    })
  } catch (e) {
    if (e instanceof CouponAdminError) throw e
    console.error('[sendCoupon]', e)
    throw new CouponAdminError(e instanceof Error ? e.message : '失败')
  }
}

// 对齐 CouponController::batchSendCoupon
export async function batchSendCoupon(input: {
  uids: number[]
  couponList: Array<{ coupon_id: number, num: number }>
  remark: string
  adminId: number
  adminNickname: string
}): Promise<void> {
  const maxNum = 1000
  let totalNum = 0
  for (const item of input.couponList) {
    if (item.num > maxNum) throw new CouponAdminError(`单次最多发放${maxNum}张`)
    totalNum += item.num
  }
  if (totalNum * input.uids.length > 5000) {
    throw new CouponAdminError('单次最多发放5000张')
  }

  const couponIds = input.couponList.map((c) => c.coupon_id)
  const coupons = await db
    .select({
      couponId: mhCoupon.couponId,
      name: mhCoupon.name,
      attrType: mhCoupon.attrType,
      attrValue: mhCoupon.attrValue,
      minPrice: mhCoupon.minPrice,
      expireType: mhCoupon.expireType,
      expireDay: mhCoupon.expireDay,
    })
    .from(mhCoupon)
    .where(and(inArray(mhCoupon.couponId, couponIds), eq(mhCoupon.status, STATUS_NORMAL)))
  const couponMap = new Map(coupons.map((c) => [c.couponId, c]))
  if (couponMap.size !== couponIds.length) throw new CouponAdminError('数据不存在')

  const users = await db
    .select({ uid: mhUser.uid })
    .from(mhUser)
    .where(and(inArray(mhUser.uid, input.uids), eq(mhUser.status, STATUS_NORMAL)))
  if (users.length !== input.uids.length) throw new CouponAdminError('用户不存在')

  const redis = await ensureRedis()
  const lockKey = buildRedisKey('admin:submit:limit:batchSendCoupon')
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 30)
  else throw new CouponAdminError('操作频繁，请稍后重试')

  const now = getHongKongNow()
  const introduce = `操作人ID：${input.adminId}，操作人昵称：${input.adminNickname}`

  try {
    await db.transaction(async (tx) => {
      for (const uid of input.uids) {
        for (const item of input.couponList) {
          const coupon = couponMap.get(item.coupon_id)!
          const expireTime = calcExpireTime(coupon.expireType, coupon.expireDay)
          for (let i = 0; i < item.num; i++) {
            const [uc] = await tx
              .insert(mhUserCoupons)
              .values({
                couponId: item.coupon_id,
                uid,
                expireTime,
                sourceId: SOURCE_ADMIN_SEND,
                remark: input.remark,
                createTime: now,
              })
              .returning({ userCouponId: mhUserCoupons.userCouponId })
            if (!uc) throw new CouponAdminError('发放失败')

            const [rec] = await tx
              .insert(mhUserCouponsSourceRecord)
              .values({
                userCouponId: uc.userCouponId,
                sendUid: input.adminId,
                receiveUid: uid,
                couponId: item.coupon_id,
                sourceId: SOURCE_ADMIN_SEND,
                introduce,
                createTime: now,
              })
              .returning({ id: mhUserCouponsSourceRecord.userCouponsSourceRecordId })
            if (!rec) throw new CouponAdminError('记录添加失败')
          }

          const [msg] = await tx
            .insert(mhMessage)
            .values({
              title: SEND_COUPON_TITLE,
              content: sendCouponContent(coupon.name, item.num),
              isRelease: IS_RELEASE_SHOW,
              toUid: uid,
              isAll: 0,
              createTime: now,
            })
            .returning({ messageId: mhMessage.messageId })
          if (!msg) throw new CouponAdminError('消息添加失败')
        }
      }
      // socket rewardPop 未迁，跳过推送
    })
  } catch (e) {
    if (e instanceof CouponAdminError) throw e
    console.error('[batchSendCoupon]', e)
    throw new CouponAdminError(e instanceof Error ? e.message : '失败')
  } finally {
    await redis.del(lockKey)
  }
}

// 对齐 CouponController::sendAllUserCoupon
export async function sendAllUserCoupon(input: {
  couponId: number
  adminId: number
  adminNickname: string
}): Promise<void> {
  const [coupon] = await db
    .select({
      name: mhCoupon.name,
      expireType: mhCoupon.expireType,
      expireDay: mhCoupon.expireDay,
    })
    .from(mhCoupon)
    .where(and(eq(mhCoupon.couponId, input.couponId), eq(mhCoupon.status, STATUS_NORMAL)))
    .limit(1)
  if (!coupon) throw new CouponAdminError('数据不存在')

  const redis = await ensureRedis()
  const lockKey = buildRedisKey('admin:submit:limit:sendAllCoupon')
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 300)
  else throw new CouponAdminError('操作频繁，请稍后重试')

  const expireTime = calcExpireTime(coupon.expireType, coupon.expireDay)
  const now = getHongKongNow()
  const introduce = `操作人ID：${input.adminId}，操作人昵称：${input.adminNickname}`

  try {
    await db.transaction(async (tx) => {
      // 对齐 chunkById(500, ..., 'uid')
      let lastUid = 0
      while (true) {
        const users = await tx
          .select({ uid: mhUser.uid })
          .from(mhUser)
          .where(and(eq(mhUser.status, STATUS_NORMAL), gt(mhUser.uid, lastUid)))
          .orderBy(asc(mhUser.uid))
          .limit(500)
        if (users.length === 0) break

        for (const user of users) {
          const [uc] = await tx
            .insert(mhUserCoupons)
            .values({
              couponId: input.couponId,
              uid: user.uid,
              expireTime,
              sourceId: SOURCE_ADMIN_SEND,
              remark: '',
              createTime: now,
            })
            .returning({ userCouponId: mhUserCoupons.userCouponId })
          if (!uc) throw new CouponAdminError('发放失败')

          const [rec] = await tx
            .insert(mhUserCouponsSourceRecord)
            .values({
              userCouponId: uc.userCouponId,
              sendUid: input.adminId,
              receiveUid: user.uid,
              couponId: input.couponId,
              sourceId: SOURCE_ADMIN_SEND,
              introduce,
              createTime: now,
            })
            .returning({ id: mhUserCouponsSourceRecord.userCouponsSourceRecordId })
          if (!rec) throw new CouponAdminError('记录添加失败')
        }
        lastUid = users[users.length - 1].uid
      }

      const [msg] = await tx
        .insert(mhMessage)
        .values({
          title: SEND_COUPON_TITLE,
          content: sendCouponContent(coupon.name, 1),
          isRelease: IS_RELEASE_SHOW,
          toUid: 0,
          isAll: MESSAGE_IS_ALL_YES,
          createTime: now,
        })
        .returning({ messageId: mhMessage.messageId })
      if (!msg) throw new CouponAdminError('消息添加失败')
    })
  } catch (e) {
    if (e instanceof CouponAdminError) throw e
    console.error('[sendAllUserCoupon]', e)
    throw new CouponAdminError(e instanceof Error ? e.message : '失败')
  } finally {
    await redis.del(lockKey)
  }
}
