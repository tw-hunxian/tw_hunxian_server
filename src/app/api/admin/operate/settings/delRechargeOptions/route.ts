import { requireAdminAuth } from '@/lib/admin/auth'
import { RechargeOptionsAdminError, delRechargeOptions } from '@/lib/admin/recharge-options'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/delRechargeOptions
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const rechargeOptionsId = Number(body.recharge_options_id)
  if (!Number.isInteger(rechargeOptionsId)) return fail('ID格式不正确')
  if (body.recharge_options_id == null || body.recharge_options_id === '') return fail('充值选项不能为空')

  try {
    await delRechargeOptions(rechargeOptionsId)
    return ok(null)
  } catch (e) {
    if (e instanceof RechargeOptionsAdminError) return fail(e.message)
    console.error('[delRechargeOptions]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
