import { requireAdminAuth } from '@/lib/admin/auth'
import { FlowRankingAdminError, getFlowRankingSendReward } from '@/lib/admin/flow-ranking'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getFlowRankingSendReward — 对齐 FlowRankingController::getFlowRankingSendReward
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const pageRaw = url.searchParams.get('page')
  const limitRaw = url.searchParams.get('limit')
  const flowRankingId = Number(url.searchParams.get('flow_ranking_id'))

  const page = pageRaw != null && pageRaw !== '' ? Number(pageRaw) : 1
  const limit = limitRaw != null && limitRaw !== '' ? Number(limitRaw) : 20
  if (pageRaw != null && pageRaw !== '' && !Number.isInteger(page)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('分页长度格式有误')
  if (!url.searchParams.get('flow_ranking_id') || !Number.isInteger(flowRankingId) || flowRankingId < 1) {
    return fail('主键ID格式不正确')
  }

  try {
    const data = await getFlowRankingSendReward(page, limit, flowRankingId)
    return ok(data)
  } catch (e) {
    if (e instanceof FlowRankingAdminError) return fail(e.message)
    console.error('[getFlowRankingSendReward]', e)
    return fail('失败')
  }
}
