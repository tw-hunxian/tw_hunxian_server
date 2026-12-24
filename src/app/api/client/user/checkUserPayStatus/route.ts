import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { isMissingParam, readJsonBody } from '@/lib/client/request-body'
import { checkUserPayStatus } from '@/lib/client/usdt-order'
import { logApiError } from '@/lib/common/api-error-log'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/user/checkUserPayStatus — 1:1 迁移自 UserController::checkUserPayStatus
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const body = await readJsonBody(request)
  if (isMissingParam(body.order_id)) return fail('訂單號格式有誤')

  try {
    const data = await checkUserPayStatus(uid, String(body.order_id))
    return ok(data)
  }
  catch (error) {
    await logApiError({ route: '/api/client/user/checkUserPayStatus', error })
    return fail('系統繁忙,請稍後重試')
  }
}
