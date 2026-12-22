import 'server-only'
import { and, asc, count, desc, eq, lte, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhBoundless, mhCasing, mhCoupon, mhKing, mhLimited, mhStages, mhTouch, mhUserCoupons } from '@/db/schema'
import { fenToYuan } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'

const USABLE_MODE_BAN = 1
const USABLE_MODE_ALLOW = 2
const ATTR_TYPE_FULL_SUB = 1
const COUPON_UNUSED = 0
const COUPON_EXPIRED = 2

export class UserCouponError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UserCouponError'
  }
}

// 对齐 UserCouponsModel::expireHandle
export async function expireUserCoupons(uid: number) {
  const nowSec = Math.floor(Date.now() / 1000)
  const now = getHongKongNow()
  await db
    .update(mhUserCoupons)
    .set({ status: COUPON_EXPIRED, updateTime: now })
    .where(and(
      eq(mhUserCoupons.uid, uid),
      eq(mhUserCoupons.status, COUPON_UNUSED),
      sql`${mhUserCoupons.expireTime} > 0`,
      lte(mhUserCoupons.expireTime, nowSec),
    ))
}

function parseBanIds(raw: string | null | undefined): number[] {
  try {
    const arr = raw ? JSON.parse(raw) as unknown : []
    return Array.isArray(arr) ? arr.map(Number).filter(n => Number.isFinite(n)) : []
  }
  catch {
    return []
  }
}

function couponUsableForPlay(
  usableMode: number,
  banIds: number[],
  playId: number,
): boolean {
  if (usableMode === USABLE_MODE_BAN) return !banIds.includes(playId)
  if (usableMode === USABLE_MODE_ALLOW) return banIds.includes(playId)
  return false
}

async function resolvePlayPrice(sourceId: number, id: number, num: number): Promise<{
  priceFen: number
  banField: 'ban_boundless_ids' | 'ban_limited_ids' | 'ban_casing_ids' | 'ban_king_ids' | 'ban_stages_ids' | 'ban_touch_ids' | null
}> {
  // source_id：1无限 2一番 5闯关 6盒中盒 8魔王 9对对碰
  if (sourceId === 1) {
    const [row] = await db
      .select({ price: mhBoundless.price, discountsRate: mhBoundless.discountsRate })
      .from(mhBoundless)
      .where(eq(mhBoundless.boundlessId, id))
      .limit(1)
    if (!row || Number(row.discountsRate ?? 0) > 0) return { priceFen: 0, banField: 'ban_boundless_ids' }
    return { priceFen: Number(row.price) * num, banField: 'ban_boundless_ids' }
  }
  if (sourceId === 2) {
    const [row] = await db
      .select({ price: mhLimited.price, discountsRate: mhLimited.discountsRate })
      .from(mhLimited)
      .where(eq(mhLimited.limitedId, id))
      .limit(1)
    if (!row || Number(row.discountsRate ?? 0) > 0) return { priceFen: 0, banField: 'ban_limited_ids' }
    return { priceFen: Number(row.price) * num, banField: 'ban_limited_ids' }
  }
  if (sourceId === 5) {
    // 闯关无 discounts_rate 业务折扣；现库 mh_stages 虽有列但不参与可用券价
    const [row] = await db
      .select({ price: mhStages.price })
      .from(mhStages)
      .where(eq(mhStages.stagesId, id))
      .limit(1)
    if (!row) return { priceFen: 0, banField: 'ban_stages_ids' }
    return { priceFen: Number(row.price) * num, banField: 'ban_stages_ids' }
  }
  if (sourceId === 6) {
    const [row] = await db
      .select({ price: mhCasing.price, discountsRate: mhCasing.discountsRate })
      .from(mhCasing)
      .where(eq(mhCasing.casingId, id))
      .limit(1)
    if (!row || Number(row.discountsRate ?? 0) > 0) return { priceFen: 0, banField: 'ban_casing_ids' }
    return { priceFen: Number(row.price) * num, banField: 'ban_casing_ids' }
  }
  if (sourceId === 8) {
    const [row] = await db
      .select({ price: mhKing.price, discountsRate: mhKing.discountsRate })
      .from(mhKing)
      .where(eq(mhKing.kingId, id))
      .limit(1)
    if (!row || Number(row.discountsRate ?? 0) > 0) return { priceFen: 0, banField: 'ban_king_ids' }
    return { priceFen: Number(row.price) * num, banField: 'ban_king_ids' }
  }
  if (sourceId === 9) {
    const [row] = await db
      .select({ price: mhTouch.price, discountsRate: mhTouch.discountsRate })
      .from(mhTouch)
      .where(eq(mhTouch.touchId, id))
      .limit(1)
    if (!row || Number(row.discountsRate ?? 0) > 0) return { priceFen: 0, banField: 'ban_touch_ids' }
    return { priceFen: Number(row.price) * num, banField: 'ban_touch_ids' }
  }
  throw new UserCouponError('來源參數錯誤')
}

// 对齐 UserCouponsModel::clientUsableCoupons（source 2/8）
export async function listUsableCoupons(args: {
  uid: number
  sourceId: number
  id: number
  num: number
  page: number
  pageSize: number
}) {
  const page = Math.max(1, args.page)
  const pageSize = Math.min(50, Math.max(10, args.pageSize))
  await expireUserCoupons(args.uid)

  const { priceFen, banField } = await resolvePlayPrice(args.sourceId, args.id, args.num)
  if (priceFen <= 0 || !banField) {
    return { page, page_size: pageSize, total: 0, list: [] as Array<Record<string, unknown>> }
  }

  const rows = await db
    .select({
      userCouponId: mhUserCoupons.userCouponId,
      name: mhCoupon.name,
      attrType: mhCoupon.attrType,
      attrValue: mhCoupon.attrValue,
      minPrice: mhCoupon.minPrice,
      expireTime: mhUserCoupons.expireTime,
      status: mhUserCoupons.status,
      usableMode: mhCoupon.usableMode,
      banBoundlessIds: mhCoupon.banBoundlessIds,
      banLimitedIds: mhCoupon.banLimitedIds,
      banCasingIds: mhCoupon.banCasingIds,
      banKingIds: mhCoupon.banKingIds,
      banStagesIds: mhCoupon.banStagesIds,
      banTouchIds: mhCoupon.banTouchIds,
    })
    .from(mhUserCoupons)
    .leftJoin(mhCoupon, eq(mhCoupon.couponId, mhUserCoupons.couponId))
    .where(and(
      eq(mhUserCoupons.uid, args.uid),
      eq(mhUserCoupons.status, COUPON_UNUSED),
      lte(mhCoupon.minPrice, priceFen),
      args.num > 1 ? eq(mhCoupon.attrType, ATTR_TYPE_FULL_SUB) : sql`true`,
    ))
    .orderBy(desc(mhUserCoupons.userCouponId))

  const filtered = rows.filter((row) => {
    const banRaw = banField === 'ban_boundless_ids'
      ? row.banBoundlessIds
      : banField === 'ban_casing_ids'
        ? row.banCasingIds
        : banField === 'ban_king_ids'
          ? row.banKingIds
          : banField === 'ban_stages_ids'
            ? row.banStagesIds
            : banField === 'ban_touch_ids'
              ? row.banTouchIds
              : row.banLimitedIds
    return couponUsableForPlay(Number(row.usableMode ?? 0), parseBanIds(banRaw), args.id)
  })

  const total = filtered.length
  const slice = filtered.slice((page - 1) * pageSize, page * pageSize)
  const list = slice.map((item) => ({
    user_coupon_id: item.userCouponId,
    name: item.name ?? '',
    attr_type: Number(item.attrType ?? 0),
    attr_value: Number(item.attrType) === 1
      ? fenToYuan(item.attrValue)
      : Number(item.attrValue ?? 0),
    min_price: fenToYuan(item.minPrice),
    expire_time: Number(item.expireTime ?? 0),
    status: Number(item.status ?? 0),
  }))

  return { page, page_size: pageSize, total, list }
}

export type UserCouponListItem = {
  name: string
  attr_type: number
  attr_value: number
  min_price: number
  expire_time: number
  status: number
}

// 1:1 迁移自 UserCouponsModel::clientUserCoupons + UserController::userCoupons
export async function listUserCoupons(args: {
  uid: number
  status: number
  page: number
  pageSize: number
}) {
  const page = Math.max(1, args.page)
  const pageSize = Math.min(50, Math.max(10, args.pageSize))
  const status = args.status

  await expireUserCoupons(args.uid)

  const where = and(
    eq(mhUserCoupons.uid, args.uid),
    eq(mhUserCoupons.status, status),
  )

  const [totalRow] = await db
    .select({ c: count() })
    .from(mhUserCoupons)
    .leftJoin(mhCoupon, eq(mhCoupon.couponId, mhUserCoupons.couponId))
    .where(where)

  // status：0 待使用按过期升序；1 已使用按更新降序；2 已过期按过期降序；再按 user_coupon_id 降序
  const primaryOrder = status === 0
    ? asc(mhUserCoupons.expireTime)
    : status === 1
      ? desc(mhUserCoupons.updateTime)
      : status === 2
        ? desc(mhUserCoupons.expireTime)
        : desc(mhUserCoupons.userCouponId)

  const rows = await db
    .select({
      name: mhCoupon.name,
      attrType: mhCoupon.attrType,
      attrValue: mhCoupon.attrValue,
      minPrice: mhCoupon.minPrice,
      expireTime: mhUserCoupons.expireTime,
      status: mhUserCoupons.status,
    })
    .from(mhUserCoupons)
    .leftJoin(mhCoupon, eq(mhCoupon.couponId, mhUserCoupons.couponId))
    .where(where)
    .orderBy(primaryOrder, desc(mhUserCoupons.userCouponId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  const list: UserCouponListItem[] = rows.map(item => ({
    name: item.name ?? '',
    attr_type: Number(item.attrType ?? 0),
    attr_value: Number(item.attrType) === 1
      ? fenToYuan(item.attrValue)
      : Number(item.attrValue ?? 0),
    min_price: fenToYuan(item.minPrice),
    expire_time: Number(item.expireTime ?? 0),
    status: Number(item.status ?? 0),
  }))

  return { page, page_size: pageSize, total: Number(totalRow?.c ?? 0), list }
}
