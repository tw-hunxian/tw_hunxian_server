import { requireAdminAuth } from '@/lib/admin/auth'
import { delFlowRanking, FlowRankingAdminError } from '@/lib/admin/flow-ranking'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/delFlowRanking — 对齐 FlowRankingController::delFlowRanking
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const flowRankingId = Number(body.flow_ranking_id)
  if (body.flow_ranking_id == null || !Number.isInteger(flowRankingId) || flowRankingId < 1) {
    return fail('主键ID格式不正确')
  }

  try {
    await delFlowRanking(flowRankingId)
    return ok(null)
  } catch (e) {
    if (e instanceof FlowRankingAdminError) return fail(e.message)
    console.error('[delFlowRanking]', e)
    return fail('失败')
  }
}
