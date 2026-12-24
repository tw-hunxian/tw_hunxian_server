import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getExpressOrderList, ShippingOrderError } from '@/lib/client/shipping-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/user/expressOrderList — 对齐 ShippingOrderController::expressOrderList
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const sp = new URL(request.url).searchParams
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 20)
  const sendStatus = Number(sp.get('send_status') ?? 0)

  if (!Number.isInteger(page) || page < 1) return fail('分頁格式有誤')
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 50) return fail('分頁格式有誤')
  if (!Number.isInteger(sendStatus) || sendStatus < 0 || sendStatus > 3) return fail('訂單狀態格式有誤')

  try {
    const data = await getExpressOrderList(uid, page, pageSize, sendStatus)
    return ok(data)
  }
  catch (error) {
    if (error instanceof ShippingOrderError) return fail(error.message)
    console.error('[user/expressOrderList]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
