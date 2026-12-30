import { requireAdminAuth } from '@/lib/admin/auth'
import { RollLimitAdminError, delRollLimit } from '@/lib/admin/roll-limit'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/delRollLimit
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const rollLimitId = Number(body.roll_limit_id)
  if (!Number.isInteger(rollLimitId) || rollLimitId < 1) return fail('限额ID不能为空')

  try {
    await delRollLimit(rollLimitId)
    return ok(null)
  } catch (e) {
    if (e instanceof RollLimitAdminError) return fail(e.message)
    console.error('[delRollLimit]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
