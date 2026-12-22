import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getBarrierDetail, StagesError } from '@/lib/client/stages'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/stages/barrierDetail — 对齐 StagesController::barrierDetail（免登录）
export async function GET(request: Request) {
  const stagesBarrierId = Number(new URL(request.url).searchParams.get('stages_barrier_id') ?? 0)
  if (!Number.isInteger(stagesBarrierId) || stagesBarrierId < 1) return fail('關卡參數錯誤')

  let uid = 0
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (!(error instanceof ClientAuthError)) throw error
  }

  try {
    const data = await getBarrierDetail(stagesBarrierId, uid)
    return ok(data)
  }
  catch (error) {
    if (error instanceof StagesError) return fail(error.message)
    console.error('[stages/barrierDetail]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
