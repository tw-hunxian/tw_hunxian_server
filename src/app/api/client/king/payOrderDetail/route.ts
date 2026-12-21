import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { KingError } from '@/lib/client/king'
import { getKingPayOrderDetail } from '@/lib/client/king-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/king/payOrderDetail — 对齐 KingController::payOrderDetail
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const orderId = Number(new URL(request.url).searchParams.get('order_id') ?? 0)
  if (!Number.isInteger(orderId) || orderId < 1) return fail('訂單參數錯誤')

  try {
    const data = await getKingPayOrderDetail(uid, orderId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof KingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
