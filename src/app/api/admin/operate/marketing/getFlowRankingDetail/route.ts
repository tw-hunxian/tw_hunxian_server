import { requireAdminAuth } from '@/lib/admin/auth'
import { FlowRankingAdminError, getFlowRankingDetail } from '@/lib/admin/flow-ranking'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getFlowRankingDetail — 对齐 FlowRankingController::getFlowRankingDetail
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const flowRankingId = Number(url.searchParams.get('flow_ranking_id'))
  if (!url.searchParams.get('flow_ranking_id') || !Number.isInteger(flowRankingId) || flowRankingId < 1) {
    return fail('主键ID格式不正确')
  }

  try {
    const data = await getFlowRankingDetail(flowRankingId)
    return ok(data)
  } catch (e) {
    if (e instanceof FlowRankingAdminError) return fail(e.message)
    console.error('[getFlowRankingDetail]', e)
    return fail('失败')
  }
}
