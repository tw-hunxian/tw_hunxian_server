import { requireAdminAuth } from '@/lib/admin/auth'
import { isStatusRoll, RollAdminError } from '@/lib/admin/roll-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/isStatusRoll — 对齐 RollController::isStatusRoll
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const rollId = Number(body.roll_id)
  if (!Number.isInteger(rollId) || rollId < 1) return fail('roll_id 不能为空')

  try {
    await isStatusRoll(rollId)
    return ok(null)
  } catch (e) {
    if (e instanceof RollAdminError) return fail(e.message)
    console.error('[isStatusRoll]', e)
    return fail('操作失败')
  }
}
