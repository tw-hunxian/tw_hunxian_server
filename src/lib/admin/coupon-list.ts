import { and, count, desc, eq, like, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhCoupon, mhCouponRedemptionCode } from '@/db/schema'
import { formatTs } from '@/lib/admin/roll-shared'

const STATUS_NORMAL = 0

export type CouponListParams = {
  page: number
  limit: number
  name?: string
}

// 对齐 CouponModel::getList
export async function getCouponList(params: CouponListParams) {
  const page = params.page
  const limit = params.limit
  const name = (params.name ?? '').trim()

  const whereParts: SQL[] = [eq(mhCoupon.status, STATUS_NORMAL)]
  if (name) whereParts.push(like(mhCoupon.name, `%${name}%`))
  const whereClause = and(...whereParts)!

  // leftJoin 兑换码（仅 status=正常），与旧 PHP join 条件一致
  const joinOn = and(
    eq(mhCouponRedemptionCode.couponId, mhCoupon.couponId),
    eq(mhCouponRedemptionCode.status, STATUS_NORMAL),
  )

  const [countRow] = await db
    .select({ total: count() })
    .from(mhCoupon)
    .leftJoin(mhCouponRedemptionCode, joinOn)
    .where(whereClause)

  const rows = await db
    .select({
      couponId: mhCoupon.couponId,
      name: mhCoupon.name,
      attrType: mhCoupon.attrType,
      attrValue: mhCoupon.attrValue,
      minPrice: mhCoupon.minPrice,
      expireType: mhCoupon.expireType,
      expireDay: mhCoupon.expireDay,
      usableMode: mhCoupon.usableMode,
      banBoundlessIds: mhCoupon.banBoundlessIds,
      banLimitedIds: mhCoupon.banLimitedIds,
      banCasingIds: mhCoupon.banCasingIds,
      banKingIds: mhCoupon.banKingIds,
      banStagesIds: mhCoupon.banStagesIds,
      banTouchIds: mhCoupon.banTouchIds,
      banGoldenkeyIds: mhCoupon.banGoldenkeyIds,
      introduce: mhCoupon.introduce,
      weigh: mhCoupon.weigh,
      status: mhCoupon.status,
      createTime: mhCoupon.createTime,
      updateTime: mhCoupon.updateTime,
      redemptionCode: mhCouponRedemptionCode.redemptionCode,
    })
    .from(mhCoupon)
    .leftJoin(mhCouponRedemptionCode, joinOn)
    .where(whereClause)
    .orderBy(desc(mhCoupon.weigh), desc(mhCoupon.couponId))
    .offset((page - 1) * limit)
    .limit(limit)

  const list = rows.map((r) => ({
    coupon_id: r.couponId,
    name: r.name,
    attr_type: r.attrType,
    attr_value: r.attrValue,
    min_price: r.minPrice,
    expire_type: r.expireType,
    expire_day: r.expireDay,
    usable_mode: r.usableMode,
    ban_boundless_ids: r.banBoundlessIds,
    ban_limited_ids: r.banLimitedIds,
    ban_casing_ids: r.banCasingIds,
    ban_king_ids: r.banKingIds,
    ban_stages_ids: r.banStagesIds,
    ban_touch_ids: r.banTouchIds,
    ban_goldenkey_ids: r.banGoldenkeyIds,
    introduce: r.introduce,
    weigh: r.weigh,
    status: r.status,
    create_time: r.createTime ? formatTs(r.createTime) : null,
    update_time: r.updateTime ? formatTs(r.updateTime) : null,
    redemption_code: r.redemptionCode ?? null,
  }))

  return {
    total: Number(countRow?.total ?? 0),
    page,
    limit,
    list,
  }
}
