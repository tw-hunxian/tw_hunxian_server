import 'server-only'
import { and, count, desc, eq, inArray, ne, notInArray, or } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhAd,
  mhAdCouponReceiveLog,
  mhBoundless,
  mhCasing,
  mhCoupon,
  mhKing,
  mhLimited,
  mhStages,
  mhTouch,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
} from '@/db/schema'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { getHongKongNow, getHongKongYesterdayEndUnix } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const ATTR_TYPE_AD = 1
const ATTR_TYPE_COUPON = 2
const ATTR_TYPE_INFORMATION = 11
const ATTR_TYPE_ALL_PLAY = 100
const NEW_USER_YES = 1
const EXPIRE_TYPE_DAY = 1
const SOURCE_ID_AD = 1 // 与旧库 UserCouponsModel::SOURCE_ID_AD 一致

export function detectPlatformSource(request: Request): string {
  const header = (request.headers.get('platform') ?? request.headers.get('x-platform') ?? '').trim().toLowerCase()
  return header || 'all'
}

interface CouponConfigItem {
  coupon_id?: number
  num?: number
}

interface PlayConfigItem {
  id?: number
  box_type?: number
}

async function getAdCouponData(attrValue: string) {
  if (!attrValue) return []
  let couponArr: CouponConfigItem[] = []
  try {
    const parsed = JSON.parse(attrValue)
    if (Array.isArray(parsed)) couponArr = parsed
  }
  catch {
    return []
  }
  if (couponArr.length === 0) return []

  const couponIds = couponArr.map(c => Number(c.coupon_id ?? 0)).filter(id => id > 0)
  if (couponIds.length === 0) return []

  const list = await db
    .select({
      couponId: mhCoupon.couponId,
      name: mhCoupon.name,
      attrType: mhCoupon.attrType,
      attrValue: mhCoupon.attrValue,
      minPrice: mhCoupon.minPrice,
    })
    .from(mhCoupon)
    .where(and(inArray(mhCoupon.couponId, couponIds), eq(mhCoupon.status, 0)))

  const byId = new Map(list.map(c => [c.couponId, c]))
  const data = []
  for (const val of couponArr) {
    const couponId = Number(val.coupon_id ?? 0)
    const coupon = byId.get(couponId)
    if (!couponId || !coupon) continue
    data.push({
      coupon_id: couponId,
      name: coupon.name,
      attr_type: Number(coupon.attrType),
      attr_value: Number(coupon.attrType) === 1 ? fenToYuan(coupon.attrValue) : coupon.attrValue,
      min_price: fenToYuan(coupon.minPrice),
      num: Number(val.num ?? 1),
    })
  }
  return data
}

async function getAdPlayData(attrValue: string, domain: string) {
  if (!attrValue) return []
  let playList: PlayConfigItem[] = []
  try {
    const parsed = JSON.parse(attrValue)
    if (Array.isArray(parsed)) playList = parsed
  }
  catch {
    return []
  }
  if (playList.length === 0) return []

  const data = []
  for (const play of playList) {
    const id = Number(play?.id ?? 0)
    const boxType = Number(play?.box_type ?? 0)
    if (!id || !boxType) continue

    let box: { name: string, coverPic: string, price: number, discountsRate?: number } | undefined
    if (boxType === 1) {
      ;[box] = await db.select({ name: mhBoundless.name, coverPic: mhBoundless.coverPic, price: mhBoundless.price, discountsRate: mhBoundless.discountsRate }).from(mhBoundless).where(eq(mhBoundless.boundlessId, id)).limit(1)
    }
    else if (boxType === 2) {
      ;[box] = await db.select({ name: mhLimited.name, coverPic: mhLimited.coverPic, price: mhLimited.price, discountsRate: mhLimited.discountsRate }).from(mhLimited).where(eq(mhLimited.limitedId, id)).limit(1)
    }
    else if (boxType === 5) {
      ;[box] = await db.select({ name: mhStages.name, coverPic: mhStages.coverPic, price: mhStages.price }).from(mhStages).where(eq(mhStages.stagesId, id)).limit(1)
    }
    else if (boxType === 6) {
      ;[box] = await db.select({ name: mhCasing.name, coverPic: mhCasing.coverPic, price: mhCasing.price, discountsRate: mhCasing.discountsRate }).from(mhCasing).where(eq(mhCasing.casingId, id)).limit(1)
    }
    else if (boxType === 8) {
      ;[box] = await db.select({ name: mhKing.name, coverPic: mhKing.coverPic, price: mhKing.price, discountsRate: mhKing.discountsRate }).from(mhKing).where(eq(mhKing.kingId, id)).limit(1)
    }
    else if (boxType === 9) {
      ;[box] = await db.select({ name: mhTouch.name, coverPic: mhTouch.coverPic, price: mhTouch.price, discountsRate: mhTouch.discountsRate }).from(mhTouch).where(eq(mhTouch.touchId, id)).limit(1)
    }

    if (!box) continue
    const discountsRate = Number(box.discountsRate ?? 0)
    const priceYuan = fenToYuan(box.price)
    const realPrice = discountsRate > 0 && box.price > 1
      ? fenToYuan(Math.trunc((box.price * discountsRate) / 10))
      : priceYuan

    data.push({
      id,
      box_type: boxType,
      name: box.name,
      cover_pic: getFullPath(box.coverPic, domain),
      discounts_rate: discountsRate,
      price: priceYuan,
      real_price: realPrice,
    })
  }
  return data
}

export async function getClientAdList(params: { page: number, pageSize: number, type: number, uid: number, platform: string }) {
  let newUser = 0
  let receivedCouponAdIds: number[] = []

  if (params.uid > 0) {
    const [user] = await db
      .select({ firstExpenditureTime: mhUser.firstExpenditureTime })
      .from(mhUser)
      .where(eq(mhUser.uid, params.uid))
      .limit(1)
    newUser = user?.firstExpenditureTime ? 0 : 1

    const logs = await db
      .select({ adId: mhAdCouponReceiveLog.adId })
      .from(mhAdCouponReceiveLog)
      .where(eq(mhAdCouponReceiveLog.uid, params.uid))
    receivedCouponAdIds = logs.map(l => l.adId)
  }

  const conditions = [
    eq(mhAd.isRelease, 1),
    eq(mhAd.status, 0),
    params.platform !== 'all' ? inArray(mhAd.platform, [params.platform, 'all']) : eq(mhAd.platform, 'all'),
    params.type === ATTR_TYPE_INFORMATION ? eq(mhAd.attrType, ATTR_TYPE_INFORMATION) : ne(mhAd.attrType, ATTR_TYPE_INFORMATION),
  ]

  if (newUser === 0) conditions.push(eq(mhAd.newUser, 0))
  if (receivedCouponAdIds.length > 0) {
    conditions.push(or(ne(mhAd.attrType, ATTR_TYPE_COUPON), notInArray(mhAd.adId, receivedCouponAdIds))!)
  }

  const whereClause = and(...conditions)
  const [{ total }] = await db.select({ total: count() }).from(mhAd).where(whereClause)
  const rows = await db
    .select({
      ad_id: mhAd.adId,
      platform: mhAd.platform,
      title: mhAd.title,
      cover_pic: mhAd.coverPic,
      attr_type: mhAd.attrType,
      attr_value: mhAd.attrValue,
      new_user: mhAd.newUser,
    })
    .from(mhAd)
    .where(whereClause)
    .orderBy(desc(mhAd.weigh), desc(mhAd.adId))
    .limit(params.pageSize)
    .offset(params.pageSize * (params.page - 1))

  const domain = await getSourceDomainName()
  const list = await Promise.all(rows.map(async (item) => {
    const attrType = Number(item.attr_type)
    const base = { ...item, cover_pic: getFullPath(item.cover_pic, domain) }
    if (attrType === ATTR_TYPE_AD || attrType === ATTR_TYPE_INFORMATION) {
      return { ...base, attr_value: getFullPath(item.attr_value, domain), attr_value_data: [] }
    }
    if (attrType === ATTR_TYPE_COUPON) {
      return { ...base, attr_value_data: await getAdCouponData(item.attr_value) }
    }
    if (attrType === ATTR_TYPE_ALL_PLAY) {
      return { ...base, attr_value_data: await getAdPlayData(item.attr_value, domain) }
    }
    return { ...base, attr_value_data: [] }
  }))

  return { total, list }
}

export async function receiveAdCoupon(uid: number, adId: number): Promise<{ ok: true } | { ok: false, msg: string }> {
  const [adData] = await db
    .select()
    .from(mhAd)
    .where(and(eq(mhAd.adId, adId), eq(mhAd.attrType, ATTR_TYPE_COUPON), eq(mhAd.isRelease, 1), eq(mhAd.status, 0)))
    .limit(1)

  if (!adData) return { ok: false, msg: '活動未上架' }
  if (!adData.attrValue) return { ok: false, msg: '領取失敗，活動未配置優惠券' }

  if (Number(adData.newUser) === NEW_USER_YES) {
    const [user] = await db
      .select({ firstExpenditureTime: mhUser.firstExpenditureTime })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (user?.firstExpenditureTime) return { ok: false, msg: '領取失敗，僅限新用戶領取' }
  }

  let couponsData: CouponConfigItem[] = []
  try {
    const parsed = JSON.parse(adData.attrValue)
    if (Array.isArray(parsed)) couponsData = parsed
  }
  catch {
    return { ok: false, msg: '領取失敗，活動未配置優惠券' }
  }

  const couponDataById = new Map<number, number>()
  for (const item of couponsData) {
    const id = Number(item.coupon_id ?? 0)
    if (id > 0) couponDataById.set(id, Math.max(1, Number(item.num ?? 1)))
  }
  const couponIds = [...couponDataById.keys()]
  if (couponIds.length === 0) return { ok: false, msg: '未找到可領取的優惠券' }

  const couponsList = await db
    .select()
    .from(mhCoupon)
    .where(and(inArray(mhCoupon.couponId, couponIds), eq(mhCoupon.status, 0)))
  if (couponsList.length === 0) return { ok: false, msg: '未找到可領取的優惠券' }

  const redis = getRedis()
  const lockKey = buildRedisKey(`user:global:lock:${uid}`) // 对齐旧库 getUserGlobalLockKey
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (!locked) return { ok: false, msg: '操作過於頻繁，請稍後重試' }

  try {
    const [exists] = await db
      .select({ id: mhAdCouponReceiveLog.adCouponReceiveLogId })
      .from(mhAdCouponReceiveLog)
      .where(and(eq(mhAdCouponReceiveLog.uid, uid), eq(mhAdCouponReceiveLog.adId, adId)))
      .limit(1)
    if (exists) return { ok: false, msg: '您已領取過該優惠券' }

    const now = getHongKongNow()
    const yesterdayEnd = getHongKongYesterdayEndUnix()

    await db.transaction(async (tx) => {
      for (const coupon of couponsList) {
        const num = couponDataById.get(coupon.couponId) ?? 0
        if (num <= 0) continue
        const expireTime = Number(coupon.expireType) === EXPIRE_TYPE_DAY
          ? yesterdayEnd + coupon.expireDay * 86400
          : 0

        for (let i = 0; i < num; i++) {
          const [inserted] = await tx
            .insert(mhUserCoupons)
            .values({
              uid,
              couponId: coupon.couponId,
              expireTime,
              sourceId: SOURCE_ID_AD,
              createTime: now,
            })
            .returning({ userCouponId: mhUserCoupons.userCouponId })

          await tx.insert(mhUserCouponsSourceRecord).values({
            userCouponId: inserted.userCouponId,
            sendUid: 0,
            receiveUid: uid,
            couponId: coupon.couponId,
            sourceId: SOURCE_ID_AD,
            introduce: `广告ID：${adId}`,
            createTime: now,
          })
        }
      }

      await tx.insert(mhAdCouponReceiveLog).values({
        uid,
        adId,
        createTime: now,
      })
    })

    return { ok: true }
  }
  catch {
    return { ok: false, msg: '領取失敗，請稍後重試' }
  }
  finally {
    await redis.del(lockKey).catch(() => {})
  }
}
