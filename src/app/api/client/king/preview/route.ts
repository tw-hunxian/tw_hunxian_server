import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { KingError } from '@/lib/client/king'
import { previewKingBuy } from '@/lib/client/king-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/king/preview — 对齐 KingController::preview
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { king_id?: number, num?: number, user_coupon_id?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const kingId = Number(body.king_id ?? 0)
  const num = Number(body.num ?? 0)
  const userCouponId = Number(body.user_coupon_id ?? 0)
  if (!Number.isInteger(kingId) || kingId < 1) return fail('魔王賞參數錯誤')
  if (!Number.isInteger(num) || num < 1 || num > 30) return fail('數量參數錯誤')
  if (!Number.isInteger(userCouponId) || userCouponId < 0) return fail('優惠券參數錯誤')

  try {
    const data = await previewKingBuy(uid, kingId, num, userCouponId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof KingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
