import { requireAdminAuth } from '@/lib/admin/auth'
import { addRoll, RollAdminError } from '@/lib/admin/roll-mutate'
import { parseWriteBody } from '@/lib/admin/roll-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/addRoll — 对齐 RollController::addRoll
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const parsed = parseWriteBody(body, { checkTimeOrder: true })
  if (!parsed.ok) return fail(parsed.msg)

  try {
    // requireAdminAuth 保证 admin_id 存在
    await addRoll(parsed.data, auth.admin.admin_id)
    return ok(null)
  } catch (e) {
    if (e instanceof RollAdminError) return fail(e.message)
    console.error('[addRoll]', e)
    return fail('失败')
  }
}
