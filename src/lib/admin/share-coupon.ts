import { and, count, desc, eq, gte, lte, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhShareCoupon,
  mhShareCouponLimit,
  mhShareCouponReceiveRecord,
  mhUser,
} from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'

export class ShareCouponAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ShareCouponAdminError'
  }
}

const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const COMMON_USER = 0 // UserModel::COMMON_USER

export type CouponDateItem = { coupon_id: number, total_num: number }

function num(v: unknown): number {
  return Number(v ?? 0)
}

// coupons_date 可为 JSON 字符串或数组
export function parseCouponsDate(raw: unknown): CouponDateItem[] {
  let data: unknown = raw
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw)
    } catch {
      throw new ShareCouponAdminError('优惠券数据格式不正确')
    }
  }
  if (!Array.isArray(data) || data.length === 0) {
    throw new ShareCouponAdminError('优惠券数据格式不正确')
  }
  return data.map((item) => {
    const row = item as { coupon_id?: unknown, total_num?: unknown }
    return { coupon_id: num(row.coupon_id), total_num: num(row.total_num) }
  })
}

// 对齐 ShareCouponService::listHandle
async function listHandle(
  list: Array<{
    share_coupon_id: number
    uid: number
    code: string
    nickname: string
    avatar: string
    user_identity: number
    vip_level: number
  }>,
) {
  if (!list.length) return list

  const now = getHongKongNow()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const startDate = new Date(`${y}-${m}-${d}T00:00:00+08:00`)
  const endDate = new Date(`${y}-${m}-${d}T23:59:59+08:00`)

  const out = []
  for (const val of list) {
    const [total] = await db
      .select({
        total_price: sql<number>`COALESCE(SUM(CASE WHEN ${mhCoupon.attrType} = 1 THEN ${mhShareCouponLimit.totalNum} * ${mhCoupon.attrValue} ELSE 0 END), 0)`,
        total_num: sql<number>`COALESCE(SUM(${mhShareCouponLimit.totalNum}), 0)`,
      })
      .from(mhShareCouponLimit)
      .leftJoin(mhCoupon, eq(mhCoupon.couponId, mhShareCouponLimit.couponId))
      .where(and(
        eq(mhShareCouponLimit.shareCouponId, val.share_coupon_id),
        eq(mhShareCouponLimit.status, STATUS_NORMAL),
        eq(mhCoupon.status, STATUS_NORMAL),
      ))

    const [sendData] = await db
      .select({
        total_price: sql<number>`COALESCE(SUM(CASE WHEN ${mhCoupon.attrType} = 1 THEN ${mhShareCouponReceiveRecord.num} * ${mhCoupon.attrValue} ELSE 0 END), 0)`,
        total_num: sql<number>`COALESCE(SUM(${mhShareCouponReceiveRecord.num}), 0)`,
      })
      .from(mhShareCouponReceiveRecord)
      .leftJoin(mhCoupon, eq(mhCoupon.couponId, mhShareCouponReceiveRecord.couponId))
      .where(and(
        eq(mhShareCouponReceiveRecord.sendUid, val.uid),
        eq(mhCoupon.status, STATUS_NORMAL),
        gte(mhShareCouponReceiveRecord.createTime, startDate),
        lte(mhShareCouponReceiveRecord.createTime, endDate),
      ))

    const totalNum = num(total?.total_num)
    const totalPrice = num(total?.total_price)
    const sendNum = num(sendData?.total_num)
    const sendPrice = num(sendData?.total_price)

    out.push({
      ...val,
      total_num: totalNum,
      total_price: totalPrice,
      num: totalNum - sendNum > 0 ? totalNum - sendNum : 0,
      price: totalPrice - sendPrice > 0 ? totalPrice - sendPrice : 0,
    })
  }
  return out
}

// 对齐 ShareCouponModel::getList + ShareCouponService::listHandle
export async function getShareCouponList(page: number, limit: number) {
  const p = page > 0 ? page : 1
  const l = limit > 0 ? limit : 20
  const offset = (p - 1) * l

  const where = eq(mhShareCoupon.status, STATUS_NORMAL)
  const [totalRow] = await db
    .select({ total: count() })
    .from(mhShareCoupon)
    .leftJoin(mhUser, eq(mhUser.uid, mhShareCoupon.uid))
    .where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      share_coupon_id: mhShareCoupon.shareCouponId,
      uid: mhUser.uid,
      code: mhUser.code,
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
      user_identity: mhUser.userIdentity,
      vip_level: mhUser.vipLevel,
    })
    .from(mhShareCoupon)
    .leftJoin(mhUser, eq(mhUser.uid, mhShareCoupon.uid))
    .where(where)
    .orderBy(desc(mhShareCoupon.createTime))
    .limit(l)
    .offset(offset)

  const base = rows.map((r) => ({
    share_coupon_id: r.share_coupon_id,
    uid: num(r.uid),
    code: r.code ?? '',
    nickname: r.nickname ?? '',
    avatar: r.avatar ?? '',
    user_identity: num(r.user_identity),
    vip_level: num(r.vip_level),
  }))

  const list = await listHandle(base)
  return { total, page: p, limit: l, list }
}

// 对齐 ShareCouponModel::getDetail
export async function getShareCouponDetail(shareCouponId: number) {
  const rows = await db
    .select({
      coupon_id: mhCoupon.couponId,
      name: mhCoupon.name,
      total_num: mhShareCouponLimit.totalNum,
    })
    .from(mhShareCoupon)
    .leftJoin(mhShareCouponLimit, eq(mhShareCouponLimit.shareCouponId, mhShareCoupon.shareCouponId))
    .leftJoin(mhCoupon, eq(mhCoupon.couponId, mhShareCouponLimit.couponId))
    .where(and(
      eq(mhShareCoupon.shareCouponId, shareCouponId),
      eq(mhShareCoupon.status, STATUS_NORMAL),
      eq(mhShareCouponLimit.status, STATUS_NORMAL),
      eq(mhCoupon.status, STATUS_NORMAL),
    ))

  return rows.map((r) => ({
    coupon_id: r.coupon_id,
    name: r.name,
    total_num: r.total_num,
  }))
}

async function assertNonCommonUser(uid: number) {
  const [user] = await db
    .select({ userIdentity: mhUser.userIdentity, status: mhUser.status })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user || user.status !== STATUS_NORMAL) {
    throw new ShareCouponAdminError('用户不存在')
  }
  if (user.userIdentity === COMMON_USER) {
    throw new ShareCouponAdminError('用户非营销')
  }
}

// 对齐 ShareCouponController::addShareCouponLimit
export async function addShareCouponLimit(uid: number, couponsDate: CouponDateItem[]) {
  await assertNonCommonUser(uid)

  const [exists] = await db
    .select({ id: mhShareCoupon.shareCouponId })
    .from(mhShareCoupon)
    .where(and(eq(mhShareCoupon.uid, uid), eq(mhShareCoupon.status, STATUS_NORMAL)))
    .limit(1)
  if (exists) throw new ShareCouponAdminError('数据已存在')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(mhShareCoupon)
        .values({ uid, createTime: now, status: STATUS_NORMAL })
        .returning({ shareCouponId: mhShareCoupon.shareCouponId })
      const shareCouponId = inserted.shareCouponId

      await tx.insert(mhShareCouponLimit).values(
        couponsDate.map((v) => ({
          shareCouponId,
          couponId: v.coupon_id,
          totalNum: v.total_num,
          status: STATUS_NORMAL,
          createTime: now,
        })),
      )
    })
  } catch (e) {
    if (e instanceof ShareCouponAdminError) throw e
    throw new ShareCouponAdminError('添加失败')
  }
}

// 对齐 ShareCouponController::editShareCouponLimit
export async function editShareCouponLimit(shareCouponId: number, couponsDate: CouponDateItem[]) {
  const [shareCoupon] = await db
    .select()
    .from(mhShareCoupon)
    .where(and(eq(mhShareCoupon.shareCouponId, shareCouponId), eq(mhShareCoupon.status, STATUS_NORMAL)))
    .limit(1)
  if (!shareCoupon) throw new ShareCouponAdminError('数据未找到')

  await assertNonCommonUser(shareCoupon.uid)

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhShareCoupon)
        .set({ updateTime: now })
        .where(eq(mhShareCoupon.shareCouponId, shareCouponId))

      // 旧限额软删后整批插入新限额
      await tx
        .update(mhShareCouponLimit)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(and(
          eq(mhShareCouponLimit.shareCouponId, shareCouponId),
          eq(mhShareCouponLimit.status, STATUS_NORMAL),
        ))

      await tx.insert(mhShareCouponLimit).values(
        couponsDate.map((v) => ({
          shareCouponId,
          couponId: v.coupon_id,
          totalNum: v.total_num,
          status: STATUS_NORMAL,
          createTime: now,
        })),
      )
    })
  } catch (e) {
    if (e instanceof ShareCouponAdminError) throw e
    throw new ShareCouponAdminError('编辑失败')
  }
}

// 对齐 ShareCouponController::delShareCouponLimit — 软删
export async function delShareCouponLimit(shareCouponId: number) {
  const [shareCoupon] = await db
    .select({ id: mhShareCoupon.shareCouponId })
    .from(mhShareCoupon)
    .where(and(eq(mhShareCoupon.shareCouponId, shareCouponId), eq(mhShareCoupon.status, STATUS_NORMAL)))
    .limit(1)
  if (!shareCoupon) throw new ShareCouponAdminError('数据未找到')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhShareCoupon)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhShareCoupon.shareCouponId, shareCouponId))

      await tx
        .update(mhShareCouponLimit)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(and(
          eq(mhShareCouponLimit.shareCouponId, shareCouponId),
          eq(mhShareCouponLimit.status, STATUS_NORMAL),
        ))
    })
  } catch (e) {
    if (e instanceof ShareCouponAdminError) throw e
    throw new ShareCouponAdminError('删除失败')
  }
}
