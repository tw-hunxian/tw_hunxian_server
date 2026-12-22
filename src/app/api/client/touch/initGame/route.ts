import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { TouchError, initGame } from '@/lib/client/touch'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/touch/initGame — 对齐 TouchController::initGame
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { order_id?: number, wish_digit?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const orderId = Number(body.order_id ?? 0)
  const wishDigit = Number(body.wish_digit ?? 0)
  if (!Number.isInteger(orderId) || orderId < 1) return fail('訂單參數錯誤')
  if (!Number.isInteger(wishDigit) || wishDigit < 1 || wishDigit > 11) return fail('許願數字參數錯誤')

  try {
    const data = await initGame(uid, orderId, wishDigit)
    return ok(data)
  }
  catch (error) {
    if (error instanceof TouchError) return fail(error.message)
    console.error('[touch/initGame]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
