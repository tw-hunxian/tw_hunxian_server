import { EmailError, sendBindEmailCode } from '@/lib/client/email'
import { isMissingParam, readJsonBody } from '@/lib/client/request-body'
import { logApiError } from '@/lib/common/api-error-log'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/sendEmail — 1:1 迁移自 LoginController::sendEmail
export async function POST(request: Request) {
  const body = await readJsonBody(request)

  if (isMissingParam(body.email)) return fail('email 格式有誤')
  if (isMissingParam(body.choice) || !Number.isInteger(Number(body.choice))) return fail('choice 錯誤！')

  const email = String(body.email).trim()
  const choice = Number(body.choice)

  // 简单邮箱格式（对齐 Validator email）
  if (!/^[\w.%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) return fail('email 格式有誤')

  try {
    if (choice !== 1) return fail('choice 錯誤！')
    await sendBindEmailCode(email)
    return ok([], '郵件發送成功')
  }
  catch (error) {
    if (error instanceof EmailError) return fail(error.message)
    await logApiError({ route: '/api/client/sendEmail', error })
    return fail('系統繁忙,請稍後重試')
  }
}
