import { requireAdminAuth } from '@/lib/admin/auth'
import { MilkSubsidyRuleAdminError, delRule } from '@/lib/admin/milk-subsidy-rule'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/subsidy/delRule
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const milkSubsidyRuleId = Number(body.milk_subsidy_rule_id)
  if (!Number.isInteger(milkSubsidyRuleId) || milkSubsidyRuleId < 1) return fail('奶补规则ID格式不正确')

  try {
    await delRule(milkSubsidyRuleId)
    return ok(null)
  } catch (e) {
    if (e instanceof MilkSubsidyRuleAdminError) return fail(e.message)
    console.error('[subsidy/delRule]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
