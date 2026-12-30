import { requireAdminAuth } from '@/lib/admin/auth'
import { getShareCouponDetail } from '@/lib/admin/share-coupon'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/settings/getShareCouponDetail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const shareCouponId = Number(new URL(req.url).searchParams.get('share_coupon_id'))
  if (!Number.isInteger(shareCouponId) || shareCouponId < 1) return fail('分享优惠券ID格式不正确')

  const data = await getShareCouponDetail(shareCouponId)
  return ok(data)
}
