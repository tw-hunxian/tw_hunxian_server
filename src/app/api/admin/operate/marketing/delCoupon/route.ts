import { requireAdminAuth } from '@/lib/admin/auth'
import { delCoupon, CouponAdminError } from '@/lib/admin/coupon-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/delCoupon — 对齐 CouponController::del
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
  if (!Number.isInteger(couponId) || couponId < 1) return fail('优惠券ID格式有误')

  try {
    await delCoupon(couponId)
    return ok(null)
  } catch (e) {
    if (e instanceof CouponAdminError) return fail(e.message)
    console.error('[delCoupon]', e)
    return fail('失败')
  }
}
