import { requireAdminAuth } from '@/lib/admin/auth'
import { editBoundless, BoundlessAdminError } from '@/lib/admin/boundless-mutate'
import { parseWriteBody } from '@/lib/admin/boundless-parse'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/boundless/edit — 对齐 BoundlessController::edit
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

  const parsed = parseWriteBody(body)
  if (!parsed.ok) return fail(parsed.msg)

  try {
    await editBoundless(boundlessId, parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof BoundlessAdminError) return fail(e.message)
    console.error('[boundless/edit]', e)
    return fail('操作失败')
  }
}
