import { requireAdminAuth } from '@/lib/admin/auth'
import { addGoldenkey, GoldenkeyAdminError } from '@/lib/admin/goldenkey-mutate'
import { parseWriteBody } from '@/lib/admin/goldenkey-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/goldenkey/add — 对齐 GoldenkeyController::add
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
    await addGoldenkey(parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof GoldenkeyAdminError) return fail(e.message)
    console.error('[goldenkey/add]', e)
    return fail('操作失败')
  }
}
