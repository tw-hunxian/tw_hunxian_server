import { requireAdminAuth } from '@/lib/admin/auth'
import { addLimited, LimitedAdminError } from '@/lib/admin/limited-mutate'
import { parseWriteBody } from '@/lib/admin/limited-parse'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/limited/add — 对齐 LimitedController::add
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
    await addLimited(parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof LimitedAdminError) return fail(e.message)
    console.error('[limited/add]', e)
    return fail('操作失败')
  }
}
