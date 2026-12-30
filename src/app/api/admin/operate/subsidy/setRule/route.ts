import { requireAdminAuth } from '@/lib/admin/auth'
import { MilkSubsidyRuleAdminError, setRule, type RewardItem } from '@/lib/admin/milk-subsidy-rule'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

const PLAY_TYPES = new Set([0, 1, 2, 5, 6, 7, 8, 9])

// POST /api/admin/operate/subsidy/setRule
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const ruleIdRaw = body.milk_subsidy_rule_id
  const milkSubsidyRuleId = ruleIdRaw == null || ruleIdRaw === '' ? 0 : Number(ruleIdRaw)
  if (ruleIdRaw != null && ruleIdRaw !== '' && (!Number.isInteger(milkSubsidyRuleId) || milkSubsidyRuleId < 1)) {
    return fail('奶补规则ID格式不正确')
  }

  const rate = Number(body.rate)
  if (body.rate == null || Number.isNaN(rate) || rate < 0 || rate > 100) return fail('比例不能为空')
  if (body.milk_subsidy_lower == null || body.milk_subsidy_lower === '') return fail('奶补下限不能为空')

  const type = Number(body.type)
  if (!Number.isInteger(type) || type < 1 || type > 4) return fail('奶补类型格式不正确')

  const rewardType = Number(body.reward_type)
  if (![1, 2, 3].includes(rewardType)) return fail('奖励类型格式不正确')

  let rewardList: RewardItem[] = []
  if (body.reward_list != null) {
    if (!Array.isArray(body.reward_list)) return fail('奖励列表格式不正确')
    for (const item of body.reward_list) {
      if (!item || typeof item !== 'object') return fail('奖励列表格式不正确')
      const row = item as Record<string, unknown>
      const playType = Number(row.play_type)
      if (!Number.isInteger(playType) || !PLAY_TYPES.has(playType)) return fail('奖励列表格式不正确')
      if (row.reward_value == null || Number.isNaN(Number(row.reward_value))) return fail('奖励列表格式不正确')
      const num = Number(row.num)
      if (!Number.isInteger(num)) return fail('奖励列表格式不正确')
      rewardList.push({ play_type: playType, reward_value: row.reward_value as number | string, num })
    }
  }

  try {
    await setRule({
      milk_subsidy_rule_id: milkSubsidyRuleId,
      rate,
      milk_subsidy_lower_yuan: Number(body.milk_subsidy_lower),
      type,
      reward_type: rewardType,
      reward_list: rewardList,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof MilkSubsidyRuleAdminError) return fail(e.message)
    console.error('[subsidy/setRule]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
