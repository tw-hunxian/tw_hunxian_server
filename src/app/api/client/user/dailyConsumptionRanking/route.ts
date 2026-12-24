import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getDailyConsumptionRanking } from '@/lib/client/flow-ranking'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/user/dailyConsumptionRanking — 对齐 UserController::dailyConsumptionRanking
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
    const data = await getDailyConsumptionRanking(uid)
    return ok(data)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
