import { requireAdminAuth } from '@/lib/admin/auth'
import { VipRuleAdminError, editVipDayLimit } from '@/lib/admin/vip-rule'
import { yuanToFen } from '@/lib/client/format'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/editVipDayLimit
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const vipLevel = Number(body.vip_level)
  if (!Number.isInteger(vipLevel)) return fail('VIP等级不能为空')
  const dayLimitMoney = Number(body.day_limit_money)
  if (body.day_limit_money == null || Number.isNaN(dayLimitMoney) || dayLimitMoney < 0) {
    return fail('每日赠送额度格式不正确')
  }

  try {
    await editVipDayLimit(vipLevel, yuanToFen(dayLimitMoney))
    return ok(null)
  } catch (e) {
    if (e instanceof VipRuleAdminError) return fail(e.message)
    console.error('[editVipDayLimit]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
