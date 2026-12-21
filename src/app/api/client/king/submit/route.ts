import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { KingError } from '@/lib/client/king'
import { submitKingBuy } from '@/lib/client/king-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/king/submit — 对齐 KingController::submit（本批不含现金）
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { king_id?: number, num?: number, is_integral?: number, user_coupon_id?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const kingId = Number(body.king_id ?? 0)
  const num = Number(body.num ?? 0)
  const isIntegral = Number(body.is_integral ?? 1)
  const userCouponId = Number(body.user_coupon_id ?? 0)
  if (!Number.isInteger(kingId) || kingId < 1) return fail('魔王賞參數錯誤')
  if (!Number.isInteger(num) || num < 1 || num > 30) return fail('數量參數錯誤')
  if (![1, 2, 3].includes(isIntegral)) return fail('暫不支援該支付方式')
  if (!Number.isInteger(userCouponId) || userCouponId < 0) return fail('優惠券參數錯誤')

  try {
    const data = await submitKingBuy(uid, kingId, num, isIntegral, userCouponId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof KingError) return fail(error.message)
    console.error('[king/submit]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
