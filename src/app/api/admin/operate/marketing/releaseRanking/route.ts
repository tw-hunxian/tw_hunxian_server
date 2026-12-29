import { requireAdminAuth } from '@/lib/admin/auth'
import { RankingAdminError, releaseRanking } from '@/lib/admin/ranking'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/releaseRanking — 对齐 RankingController::releaseRanking
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const rankingId = Number(body.ranking_id)
  if (body.ranking_id == null || !Number.isInteger(rankingId) || rankingId < 1) {
    return fail('ranking_id格式不正确')
  }

  try {
    await releaseRanking(rankingId)
    return ok(null)
  } catch (e) {
    if (e instanceof RankingAdminError) return fail(e.message)
    console.error('[releaseRanking]', e)
    return fail('失败')
  }
}
