import { requireAdminAuth } from '@/lib/admin/auth'
import { addTouch, TouchAdminError } from '@/lib/admin/touch-mutate'
import { parseWriteBody } from '@/lib/admin/touch-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/touch/add — 对齐 TouchController::add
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
    await addTouch(parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof TouchAdminError) return fail(e.message)
    console.error('[touch/add]', e)
    return fail('操作失败')
  }
}
