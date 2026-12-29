import { requireAdminAuth } from '@/lib/admin/auth'
import { CouponAdminError } from '@/lib/admin/coupon-mutate'
import { sendCoupon } from '@/lib/admin/coupon-send'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/sendCoupon — 对齐 CouponController::sendCoupon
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
  const num = Number(body.num)
  const uid = Number(body.uid)
  const remark = typeof body.remark === 'string' ? body.remark : ''

  if (!Number.isInteger(couponId) || couponId < 1) return fail('优惠券ID格式有误')
  if (!Number.isInteger(num) || num < 1) return fail('数量格式有误')
  if (!Number.isInteger(uid) || uid < 1) return fail('用户ID格式有误')

  try {
    await sendCoupon({
      couponId,
      num,
      uid,
      remark,
      adminId: auth.admin.admin_id,
      adminNickname: auth.admin.nickname,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof CouponAdminError) return fail(e.message)
    console.error('[sendCoupon]', e)
    return fail('失败')
  }
}
