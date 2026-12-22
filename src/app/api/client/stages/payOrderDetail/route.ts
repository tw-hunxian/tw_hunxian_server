import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { StagesError } from '@/lib/client/stages'
import { getStagesPayOrderDetail } from '@/lib/client/stages-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/stages/payOrderDetail — 开奖结果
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
    const data = await getStagesPayOrderDetail(uid, orderId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof StagesError) return fail(error.message)
    console.error('[stages/payOrderDetail]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
