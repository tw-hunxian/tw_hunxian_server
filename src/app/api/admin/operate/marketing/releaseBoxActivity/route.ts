import { requireAdminAuth } from '@/lib/admin/auth'
import { BoxActivityAdminError, releaseBoxActivity } from '@/lib/admin/box-activity-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/releaseBoxActivity — 对齐 BoxActivityController::releaseBoxActivity
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const boxActivityId = Number(body.box_activity_id)
  if (!Number.isInteger(boxActivityId) || boxActivityId < 1) return fail('参数错误')

  try {
    await releaseBoxActivity(boxActivityId)
    return ok(null)
  } catch (e) {
    if (e instanceof BoxActivityAdminError) return fail(e.message)
    console.error('[releaseBoxActivity]', e)
    return fail('失败')
  }
}
