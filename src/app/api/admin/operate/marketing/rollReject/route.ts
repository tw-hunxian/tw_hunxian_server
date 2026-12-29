import { requireAdminAuth } from '@/lib/admin/auth'
import { rollReject, RollAdminError } from '@/lib/admin/roll-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/rollReject — 对齐 RollController::rollReject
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

  if (body.action === undefined || body.action === null || body.action === '') {
    return fail('action 不能为空')
  }
  const action = Number(body.action)
  if (!Number.isInteger(action) || action < 1 || action > 2) return fail('action 不能为空')

  try {
    await rollReject(rollId, action)
    return ok(null)
  } catch (e) {
    if (e instanceof RollAdminError) return fail(e.message)
    console.error('[rollReject]', e)
    return fail('操作失败')
  }
}
