import { requireAdminAuth } from '@/lib/admin/auth'
import { editCasing, CasingAdminError } from '@/lib/admin/casing-mutate'
import { parseWriteBody } from '@/lib/admin/casing-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/casing/edit — 对齐 CasingController::edit
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const casingId = Number(body.casing_id)
  if (!Number.isInteger(casingId) || casingId < 1) return fail('箱子赏 ID格式不正确')

  const parsed = parseWriteBody(body)
  if (!parsed.ok) return fail(parsed.msg)

  try {
    await editCasing(casingId, parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof CasingAdminError) return fail(e.message)
    console.error('[casing/edit]', e)
    return fail('操作失败')
  }
}
