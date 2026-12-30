import { requireAdminAuth } from '@/lib/admin/auth'
import { RechargeOptionsAdminError, addRechargeOptions } from '@/lib/admin/recharge-options'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/addRechargeOptions
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const rechargeOptions = Number(body.recharge_options)
  const giftOptions = Number(body.gift_options)
  if (!Number.isInteger(rechargeOptions)) return fail('充值格式不正确')
  if (!Number.isInteger(giftOptions)) return fail('赠送选项格式不正确')

  try {
    await addRechargeOptions(rechargeOptions, giftOptions)
    return ok(null)
  } catch (e) {
    if (e instanceof RechargeOptionsAdminError) return fail(e.message)
    console.error('[addRechargeOptions]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
