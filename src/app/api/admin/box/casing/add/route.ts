import { requireAdminAuth } from '@/lib/admin/auth'
import { addCasing, CasingAdminError } from '@/lib/admin/casing-mutate'
import { parseWriteBody } from '@/lib/admin/casing-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/casing/add — 对齐 CasingController::add
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const parsed = parseWriteBody(body)
  if (!parsed.ok) return fail(parsed.msg)

  try {
    await addCasing(parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof CasingAdminError) return fail(e.message)
    console.error('[casing/add]', e)
    return fail('操作失败')
  }
}
