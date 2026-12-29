import { requireAdminAuth } from '@/lib/admin/auth'
import { editCoupon, CouponAdminError } from '@/lib/admin/coupon-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/editCoupon — 对齐 CouponController::edit
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const couponId = Number(body.coupon_id)
  const name = typeof body.name === 'string' ? body.name : ''
  const attrType = Number(body.attr_type)
  const attrValue = Number(body.attr_value)
  const minPrice = body.min_price
  const expireType = Number(body.expire_type)
  const expireDay = Number(body.expire_day)
  const weigh = Number(body.weigh)
  const usableMode = Number(body.usable_mode)

  if (!Number.isInteger(couponId) || couponId < 1) return fail('优惠券ID不能为空')
  if (!name) return fail('名称不能为空')
  if (!Number.isInteger(attrType)) return fail('属性类型格式有误')
  if (!Number.isInteger(attrValue)) return fail('属性值格式有误')
  if (minPrice == null || minPrice === '' || Number.isNaN(Number(minPrice))) return fail('最低消费格式有误')
  if (!Number.isInteger(expireType)) return fail('过期类型格式有误')
  if (!Number.isInteger(expireDay)) return fail('过期天数格式有误')
  if (!Number.isInteger(weigh)) return fail('权重格式有误')
  if (![1, 2].includes(usableMode)) return fail('可用模式格式有误')

  try {
    await editCoupon({
      coupon_id: couponId,
      name,
      attr_type: attrType,
      attr_value: attrValue,
      min_price: minPrice as number | string,
      expire_type: expireType,
      expire_day: expireDay,
      weigh,
      desc: typeof body.desc === 'string' ? body.desc : '',
      usable_mode: usableMode,
      ban_boundless_ids: body.ban_boundless_ids,
      ban_limited_ids: body.ban_limited_ids,
      ban_stages_ids: body.ban_stages_ids,
      ban_casing_ids: body.ban_casing_ids,
      ban_goldenkey_ids: body.ban_goldenkey_ids,
      ban_king_ids: body.ban_king_ids,
      ban_touch_ids: body.ban_touch_ids,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof CouponAdminError) return fail(e.message)
    console.error('[editCoupon]', e)
    return fail('失败')
  }
}
