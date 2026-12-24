import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { bindUserEmail, EmailError } from '@/lib/client/email'
import { isMissingParam, readJsonBody } from '@/lib/client/request-body'
import { logApiError } from '@/lib/common/api-error-log'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/user/bindEmail — 1:1 迁移自 UserController::bindEmail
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
  if (isMissingParam(body.email)) return fail('email 必填')
  if (isMissingParam(body.code)) return fail('code 必填')

  const email = String(body.email).trim()
  const code = String(body.code).trim()
  if (!/^[\w.%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) return fail('email 格式有誤')
  if (!/^\d+$/.test(code)) return fail('code 格式有誤')

  try {
    await bindUserEmail(uid, email, code)
    return ok([], '郵箱綁定成功')
  }
  catch (error) {
    if (error instanceof EmailError) return fail(error.message)
    await logApiError({ route: '/api/client/user/bindEmail', error })
    return fail('系統繁忙,請稍後重試')
  }
}
