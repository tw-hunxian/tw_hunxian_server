import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getMallPointsPayOrderInfo, MallPointsError } from '@/lib/client/mall-points'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/mallPoints/payOrderInfo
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
    const data = await getMallPointsPayOrderInfo(uid, orderId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof MallPointsError) {
      console.error('[mallPoints/payOrderInfo]', error.message)
      return fail(error.message)
    }
    console.error('[mallPoints/payOrderInfo]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
