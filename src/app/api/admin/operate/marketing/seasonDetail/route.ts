import { requireAdminAuth } from '@/lib/admin/auth'
import { getSeasonDetail } from '@/lib/admin/season-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/seasonDetail — 对齐 SeasonController::detail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const seasonId = Number(searchParams.get('season_id'))
  if (!Number.isInteger(seasonId) || seasonId < 1) return fail('赛季ID格式有误')

  const data = await getSeasonDetail(seasonId)
  if (!data) return fail('数据不存在')
  return ok(data)
}
