import { requireAdminAuth } from '@/lib/admin/auth'
import { giveBadge, BadgeAdminError } from '@/lib/admin/badge'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/giveBadge — 对齐 BadgeController::giveBadge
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
  const uid = Number(body.uid)
  if (body.badge_id == null || body.badge_id === '') return fail('头衔ID格式有误')
  if (!Number.isInteger(badgeId)) return fail('头衔ID格式有误')
  if (body.uid == null || body.uid === '') return fail('UID 不能为空')
  if (!Number.isInteger(uid)) return fail('UID 不能为空')

  try {
    await giveBadge(badgeId, uid, auth.admin.admin_id ?? 0)
    return ok(null)
  } catch (e) {
    if (e instanceof BadgeAdminError) return fail(e.message)
    console.error('[giveBadge]', e)
    return fail('失败')
  }
}
