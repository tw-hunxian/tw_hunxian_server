import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { CasingError } from '@/lib/client/casing'
import { getCasingPayOrderDetail } from '@/lib/client/casing-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/casing/payOrderDetail — 对齐 CasingController::payOrderDetail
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
    const data = await getCasingPayOrderDetail(uid, orderId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof CasingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
