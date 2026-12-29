import { requireAdminAuth } from '@/lib/admin/auth'
import { delVipRule, findNormalVipRule, VipRuleAdminError } from '@/lib/admin/vip-rule'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/delVipRule — 对齐 VipRuleController::del
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const vipLevel = Number(body.vip_level)
  if (!Number.isInteger(vipLevel)) return fail('VIP等级格式不正确')

  const exists = await findNormalVipRule(vipLevel)
  if (!exists) return fail('VIP規則等級未找到')

  try {
    await delVipRule(vipLevel)
    return ok(null)
  } catch (e) {
    if (e instanceof VipRuleAdminError) return fail(e.message)
    console.error('[delVipRule]', e)
    return fail('失败')
  }
}
