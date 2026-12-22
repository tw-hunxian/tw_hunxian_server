import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { TouchError } from '@/lib/client/touch'
import { submitTouchBuy } from '@/lib/client/touch-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/touch/submit — 对齐 TouchController::submit（本批不含现金）
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { touch_id?: number, is_integral?: number, user_coupon_id?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const touchId = Number(body.touch_id ?? 0)
  const isIntegral = Number(body.is_integral ?? 1)
  const userCouponId = Number(body.user_coupon_id ?? 0)
  if (!Number.isInteger(touchId) || touchId < 1) return fail('對對碰參數錯誤')
  if (![1, 2, 3].includes(isIntegral)) return fail('暫不支援該支付方式')
  if (!Number.isInteger(userCouponId) || userCouponId < 0) return fail('優惠券參數錯誤')

  try {
    const data = await submitTouchBuy(uid, touchId, isIntegral, userCouponId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof TouchError) return fail(error.message)
    console.error('[touch/submit]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
