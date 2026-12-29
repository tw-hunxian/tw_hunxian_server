import { requireAdminAuth } from '@/lib/admin/auth'
import { delUserBadge, BadgeAdminError } from '@/lib/admin/badge'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/delUserBadge — 对齐 BadgeController::delUserBadge
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  // 对齐旧 trim(input(..., 0))；空串会变成 0
  const raw = body.receive_badge_id
  const receiveBadgeId = Number(typeof raw === 'string' ? raw.trim() : raw)
  if (body.receive_badge_id == null || body.receive_badge_id === '') return fail('头衔ID格式有误')
  if (!Number.isInteger(receiveBadgeId) || receiveBadgeId < 1) return fail('头衔ID格式有误')

  try {
    // 旧 Controller 对 Service 的 success/error 再包一层 success；Node 直接透出业务结果
    await delUserBadge(receiveBadgeId)
    return ok(null)
  } catch (e) {
    if (e instanceof BadgeAdminError) return fail(e.message)
    console.error('[delUserBadge]', e)
    return fail('失败')
  }
}
