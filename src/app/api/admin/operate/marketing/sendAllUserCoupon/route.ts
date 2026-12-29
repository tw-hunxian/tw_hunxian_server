import { requireAdminAuth } from '@/lib/admin/auth'
import { CouponAdminError } from '@/lib/admin/coupon-mutate'
import { sendAllUserCoupon } from '@/lib/admin/coupon-send'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/sendAllUserCoupon — 对齐 CouponController::sendAllUserCoupon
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
    await sendAllUserCoupon({
      couponId,
      adminId: auth.admin.admin_id,
      adminNickname: auth.admin.nickname,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof CouponAdminError) return fail(e.message)
    console.error('[sendAllUserCoupon]', e)
    return fail('失败')
  }
}
