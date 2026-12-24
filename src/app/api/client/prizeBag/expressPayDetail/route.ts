import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getExpressPayDetail, PrizeBagActionError } from '@/lib/client/prize-bag-actions'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/prizeBag/expressPayDetail
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const shippingOrderId = Number(new URL(request.url).searchParams.get('shipping_order_id') ?? 0)
  if (!Number.isInteger(shippingOrderId) || shippingOrderId < 1) return fail('訂單參數錯誤')

  try {
    const data = await getExpressPayDetail(uid, shippingOrderId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof PrizeBagActionError) {
      console.error('[prizeBag/expressPayDetail]', error.message)
      return fail(error.message)
    }
    console.error('[prizeBag/expressPayDetail]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
