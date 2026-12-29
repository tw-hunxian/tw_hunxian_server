import { requireAdminAuth } from '@/lib/admin/auth'
import { getVipRuleDetail } from '@/lib/admin/vip-rule'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getVipRuleDetail — 对齐 VipRuleController::detail
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const vipLevel = Number(searchParams.get('vip_level'))
  if (!Number.isInteger(vipLevel)) return fail('VIP等级格式不正确')

  const data = await getVipRuleDetail(vipLevel)
  if (!data) return fail('VIP規則等級未找到')
  return ok(data)
}
