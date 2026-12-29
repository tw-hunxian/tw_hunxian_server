import { requireAdminAuth } from '@/lib/admin/auth'
import { MonopolyAdminError, releaseStatus } from '@/lib/admin/monopoly'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/releaseStatus — 对齐 MonopolyController::releaseStatus
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const monopolyId = Number(body.monopoly_id)
  const isRelease = Number(body.is_release)
  if (body.monopoly_id == null || !Number.isInteger(monopolyId) || monopolyId < 1) {
    return fail('monopoly_id不能為空')
  }
  if (body.is_release == null || ![0, 1].includes(isRelease)) {
    return fail('shelf_status格式不正确')
  }

  try {
    await releaseStatus(monopolyId, isRelease)
    return ok(null)
  } catch (e) {
    if (e instanceof MonopolyAdminError) return fail(e.message)
    console.error('[releaseStatus]', e)
    return fail('失败')
  }
}
