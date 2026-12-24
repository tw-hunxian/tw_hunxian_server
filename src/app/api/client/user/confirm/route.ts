import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { confirmReceive, ShippingOrderError } from '@/lib/client/shipping-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/user/confirm — 对齐 ShippingOrderController::confirm
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { express_no?: string }
  try {
    body = await request.json()
  }
  catch {
    return fail('物流單號有誤')
  }

  const expressNo = typeof body.express_no === 'string' ? body.express_no.trim() : ''
  if (!expressNo) return fail('物流單號有誤')

  try {
    const data = await confirmReceive(uid, expressNo)
    return ok(data, '收貨成功')
  }
  catch (error) {
    if (error instanceof ShippingOrderError) return fail(error.message)
    console.error('[user/confirm]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
