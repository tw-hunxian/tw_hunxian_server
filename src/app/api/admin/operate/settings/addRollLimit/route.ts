import { requireAdminAuth } from '@/lib/admin/auth'
import { RollLimitAdminError, addRollLimit } from '@/lib/admin/roll-limit'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/addRollLimit
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const uid = Number(body.uid)
  if (!Number.isInteger(uid) || uid < 1) return fail('用户ID不能为空')
  const dailyLimitMoney = Number(body.daily_limit_money)
  if (!Number.isInteger(dailyLimitMoney)) return fail('用户限额格式不正确')

  try {
    await addRollLimit(uid, dailyLimitMoney)
    return ok(null)
  } catch (e) {
    if (e instanceof RollLimitAdminError) return fail(e.message)
    console.error('[addRollLimit]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
