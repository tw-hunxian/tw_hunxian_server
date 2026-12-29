import { requireAdminAuth } from '@/lib/admin/auth'
import { delSeason, SeasonAdminError } from '@/lib/admin/season-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/delSeason — 对齐 SeasonController::del
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const seasonId = Number(body.season_id)
  if (!Number.isInteger(seasonId) || seasonId < 1) return fail('赛季ID格式有误')

  try {
    await delSeason(seasonId)
    return ok(null)
  } catch (e) {
    if (e instanceof SeasonAdminError) return fail(e.message)
    console.error('[delSeason]', e)
    return fail('失败')
  }
}
