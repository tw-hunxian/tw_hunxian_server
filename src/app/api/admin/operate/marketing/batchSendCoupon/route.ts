import { requireAdminAuth } from '@/lib/admin/auth'
import { CouponAdminError } from '@/lib/admin/coupon-mutate'
import { batchSendCoupon } from '@/lib/admin/coupon-send'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/batchSendCoupon — 对齐 CouponController::batchSendCoupon
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const uidsRaw = body.uids
  const couponListRaw = body.coupon_list
  const remark = typeof body.remark === 'string' ? body.remark : ''

  if (!Array.isArray(uidsRaw) || uidsRaw.length < 1) return fail('用户ID格式有误')
  const uids = uidsRaw.map((v) => Number(v))
  if (uids.some((u) => !Number.isInteger(u) || u < 1)) return fail('用户ID格式有误')

  if (!Array.isArray(couponListRaw) || couponListRaw.length < 1) return fail('优惠券ID格式有误')
  const couponList: Array<{ coupon_id: number, num: number }> = []
  for (const item of couponListRaw as Array<Record<string, unknown>>) {
    const couponId = Number(item.coupon_id)
    const num = Number(item.num)
    if (!Number.isInteger(couponId) || couponId < 1) return fail('优惠券ID格式有误')
    if (!Number.isInteger(num) || num < 1) return fail('数量格式有误')
    couponList.push({ coupon_id: couponId, num })
  }

  try {
    await batchSendCoupon({
      uids,
      couponList,
      remark,
      adminId: auth.admin.admin_id,
      adminNickname: auth.admin.nickname,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof CouponAdminError) return fail(e.message)
    console.error('[batchSendCoupon]', e)
    return fail('失败')
  }
}
