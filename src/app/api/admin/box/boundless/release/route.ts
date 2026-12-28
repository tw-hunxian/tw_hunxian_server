import { requireAdminAuth } from '@/lib/admin/auth'
import { releaseBoundless, BoundlessAdminError } from '@/lib/admin/boundless-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/boundless/release — 对齐 BoundlessController::release
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const boundlessId = Number(body.boundless_id)
  if (!Number.isInteger(boundlessId) || boundlessId < 1) return fail('无限赏 ID格式不正确')

  try {
    await releaseBoundless(boundlessId)
    return ok(null)
  } catch (e) {
    if (e instanceof BoundlessAdminError) return fail(e.message)
    console.error('[boundless/release]', e)
    return fail('操作失败')
  }
}
