import { requireAdminAuth } from '@/lib/admin/auth'
import { addStages, StagesAdminError } from '@/lib/admin/stages-mutate'
import { parseWriteBody } from '@/lib/admin/stages-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/stages/add — 对齐 StagesController::add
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
    await addStages(parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof StagesAdminError) return fail(e.message)
    console.error('[stages/add]', e)
    return fail('操作失败')
  }
}
