import { requireAdminAuth } from '@/lib/admin/auth'
import { delBadge, BadgeAdminError } from '@/lib/admin/badge'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/delBadge — 对齐 BadgeController::del
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const badgeId = Number(body.badge_id)
  if (body.badge_id == null || body.badge_id === '') return fail('头衔ID格式有误')
  if (!Number.isInteger(badgeId)) return fail('头衔ID格式有误')

  try {
    await delBadge(badgeId)
    return ok(null)
  } catch (e) {
    if (e instanceof BadgeAdminError) return fail(e.message)
    console.error('[delBadge]', e)
    return fail('失败')
  }
}
