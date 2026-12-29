import { requireAdminAuth } from '@/lib/admin/auth'
import { getCouponDetail } from '@/lib/admin/coupon-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/couponDetail — 对齐 CouponController::detail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const couponId = Number(searchParams.get('coupon_id'))
  if (!Number.isInteger(couponId) || couponId < 1) return fail('优惠券ID格式有误')

  const data = await getCouponDetail(couponId)
  if (!data) return fail('数据不存在')
  return ok(data)
}
