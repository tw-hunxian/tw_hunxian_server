import { requireAdminAuth } from '@/lib/admin/auth'
import { editLimited, LimitedAdminError } from '@/lib/admin/limited-mutate'
import { parseWriteBody } from '@/lib/admin/limited-parse'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/limited/edit — 对齐 LimitedController::edit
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

  const parsed = parseWriteBody(body)
  if (!parsed.ok) return fail(parsed.msg)

  try {
    await editLimited(limitedId, parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof LimitedAdminError) return fail(e.message)
    console.error('[limited/edit]', e)
    return fail('操作失败')
  }
}
