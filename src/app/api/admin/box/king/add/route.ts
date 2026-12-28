import { requireAdminAuth } from '@/lib/admin/auth'
import { addKing, KingAdminError } from '@/lib/admin/king-mutate'
import { parseWriteBody } from '@/lib/admin/king-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/king/add — 对齐 KingController::add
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
    await addKing(parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof KingAdminError) return fail(e.message)
    console.error('[king/add]', e)
    return fail('操作失败')
  }
}
