import { requireAdminAuth } from '@/lib/admin/auth'
import { releaseLimited, LimitedAdminError } from '@/lib/admin/limited-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/limited/release — 对齐 LimitedController::release
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const limitedId = Number(body.limited_id)
  if (!Number.isInteger(limitedId) || limitedId < 1) return fail('一番赏 ID格式不正确')

  try {
    await releaseLimited(limitedId)
    return ok(null)
  } catch (e) {
    if (e instanceof LimitedAdminError) return fail(e.message)
    console.error('[limited/release]', e)
    return fail('操作失败')
  }
}
