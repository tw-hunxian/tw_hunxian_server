import { requireAdminAuth } from '@/lib/admin/auth'
import { ShareCouponAdminError, editShareCouponLimit, parseCouponsDate } from '@/lib/admin/share-coupon'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/editShareCouponLimit
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const shareCouponId = Number(body.share_coupon_id)
  if (!Number.isInteger(shareCouponId) || shareCouponId < 1) return fail('分享优惠券ID格式不正确')
  if (body.coupons_date == null) return fail('优惠券数据格式不正确')

  try {
    const couponsDate = parseCouponsDate(body.coupons_date)
    await editShareCouponLimit(shareCouponId, couponsDate)
    return ok(null)
  } catch (e) {
    if (e instanceof ShareCouponAdminError) return fail(e.message)
    console.error('[editShareCouponLimit]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
