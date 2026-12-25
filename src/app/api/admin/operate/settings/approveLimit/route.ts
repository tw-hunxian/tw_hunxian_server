import { requireAdminAuth } from '@/lib/admin/auth'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/settings/approveLimit
// mh_approve_rule / mh_approve_record 未迁：审批未迁，视为通过
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const uid = Number(searchParams.get('uid'))
  const type = Number(searchParams.get('type'))
  if (!Number.isInteger(uid) || uid < 1) return fail('用户ID不能为空')
  if (!Number.isInteger(type) || type < 1 || type > 5) return fail('审批类型有误')

  // goods_id / num / price 旧接口可选；无审批表时直接放行
  return ok({ is_pass: '1' })
}
