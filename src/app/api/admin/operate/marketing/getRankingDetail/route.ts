import { requireAdminAuth } from '@/lib/admin/auth'
import { getRankingDetail, RankingAdminError } from '@/lib/admin/ranking'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getRankingDetail — 对齐 RankingController::getRankingDetail
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const rankingId = Number(url.searchParams.get('ranking_id'))
  if (!url.searchParams.get('ranking_id') || !Number.isInteger(rankingId) || rankingId < 1) {
    return fail('ranking_id格式不正确')
  }

  try {
    const data = await getRankingDetail(rankingId)
    return ok(data)
  } catch (e) {
    if (e instanceof RankingAdminError) return fail(e.message)
    console.error('[getRankingDetail]', e)
    return fail('失败')
  }
}
