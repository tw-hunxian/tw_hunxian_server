import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getUserFlowRuleList } from '@/lib/client/user-flow'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/user/getUserFlowRuleList — 1:1 迁移自 UserController::getUserFlowRuleList
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  try {
    const data = await getUserFlowRuleList(uid)
    return ok(data)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
