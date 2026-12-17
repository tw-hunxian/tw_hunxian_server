import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { LimitedError } from '@/lib/client/limited'
import { previewLimitedBuy } from '@/lib/client/limited-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/limited/preview — 对齐 LimitedController::preview
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: {
    limited_box_id?: number
    num?: number
    is_all?: number
    user_coupon_id?: number
  }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const limitedBoxId = Number(body.limited_box_id ?? 0)
  const num = Number(body.num ?? 0)
  const isAll = Number(body.is_all ?? 0)
  const userCouponId = Number(body.user_coupon_id ?? 0)

  if (!Number.isInteger(limitedBoxId) || limitedBoxId < 1) return fail('箱子參數錯誤')
  if (!Number.isInteger(num) || num < 0) return fail('數量參數錯誤')
  if (!Number.isInteger(isAll) || isAll < 0 || isAll > 1) return fail('全收參數錯誤')
  if (!Number.isInteger(userCouponId) || userCouponId < 0) return fail('優惠券參數錯誤')

  try {
    const data = await previewLimitedBuy(uid, limitedBoxId, num, isAll, userCouponId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof LimitedError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
