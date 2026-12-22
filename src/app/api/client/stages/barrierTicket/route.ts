import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getBarrierTicket, StagesError } from '@/lib/client/stages'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/stages/barrierTicket — 需登录
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const stagesBarrierId = Number(new URL(request.url).searchParams.get('stages_barrier_id') ?? 0)
  if (!Number.isInteger(stagesBarrierId) || stagesBarrierId < 1) return fail('關卡參數錯誤')

  try {
    const data = await getBarrierTicket(stagesBarrierId, uid)
    return ok(data)
  }
  catch (error) {
    if (error instanceof StagesError) return fail(error.message)
    console.error('[stages/barrierTicket]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
