import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getBarrierList, StagesError } from '@/lib/client/stages'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/stages/barrierList — 对齐 StagesController::barrierList（免登录）
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const stagesId = Number(sp.get('stages_id') ?? 0)
  const reportHot = Number(sp.get('report_hot') ?? 0)
  if (!Number.isInteger(stagesId) || stagesId < 1) return fail('闖關賞參數錯誤')
  if (reportHot !== 0 && reportHot !== 1) return fail('參數錯誤')

  let uid = 0
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (!(error instanceof ClientAuthError)) throw error
  }

  try {
    const data = await getBarrierList(stagesId, uid, reportHot)
    return ok(data)
  }
  catch (error) {
    if (error instanceof StagesError) return fail(error.message)
    console.error('[stages/barrierList]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
