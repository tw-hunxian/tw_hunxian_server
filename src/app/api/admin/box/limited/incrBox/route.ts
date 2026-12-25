import { requireAdminAuth } from '@/lib/admin/auth'
import { incrBox, LimitedAdminError } from '@/lib/admin/limited-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/limited/incrBox — 对齐 LimitedController::incrBox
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
  const num = Number(body.num)
  if (!Number.isInteger(limitedId) || limitedId < 1) return fail('一番赏 ID格式不正确')
  if (!Number.isInteger(num) || num < 1) return fail('箱子数量格式不正确')

  try {
    await incrBox(limitedId, num)
    return ok(null)
  } catch (e) {
    if (e instanceof LimitedAdminError) return fail(e.message)
    console.error('[limited/incrBox]', e)
    return fail('操作失败')
  }
}
