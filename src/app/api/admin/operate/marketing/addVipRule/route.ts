import { requireAdminAuth } from '@/lib/admin/auth'
import {
  addVipRule,
  checkVipLevelCanAdd,
  findNormalVipRule,
  VipRuleAdminError,
  type PrizeItem,
} from '@/lib/admin/vip-rule'
import { yuanToFen } from '@/lib/client/format'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

function parsePrizeList(raw: unknown, allowedTypes: number[]): PrizeItem[] | null {
  if (raw == null) return []
  if (!Array.isArray(raw)) return null
  const list: PrizeItem[] = []
  for (const item of raw) {
    const row = item as Record<string, unknown>
    const num = Number(row.num)
    const rewardType = Number(row.reward_type)
    const rewardValue = row.reward_value
    if (row.num != null && !Number.isInteger(num)) return null
    if (row.reward_type != null && (!Number.isInteger(rewardType) || !allowedTypes.includes(rewardType))) return null
    if (row.reward_value != null && Number.isNaN(Number(rewardValue))) return null
    list.push({
      num: Number.isInteger(num) ? num : Number(num) || 0,
      reward_type: rewardType,
      reward_value: rewardValue as number | string,
    })
  }
  return list
}

// POST /api/admin/operate/marketing/addVipRule — 对齐 VipRuleController::add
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
  if (body.vip_level == null || !Number.isInteger(vipLevel) || vipLevel < 0) {
    return fail('VIP等级格式不正确')
  }
  if (body.consume_lower == null || Number.isNaN(Number(body.consume_lower))) {
    return fail('等级下限格式不正确')
  }
  if (body.diy_max_consume == null || Number.isNaN(Number(body.diy_max_consume))) {
    return fail('DIY等级最大可选金额格式不正确')
  }
  if (body.icon != null && typeof body.icon !== 'string') return fail('icon 格式不正确')
  const dayPoints = body.day_points_exchange_num == null ? 0 : Number(body.day_points_exchange_num)
  if (body.day_points_exchange_num != null && (!Number.isInteger(dayPoints) || dayPoints < 0)) {
    return fail('每日可兑换数量格式不正确')
  }

  const dailyPrizeList = parsePrizeList(body.daily_prize_list, [0, 2])
  if (dailyPrizeList == null) return fail('每日赏品列表格式不正确')
  const prizeList = parsePrizeList(body.prize_list, [0, 1, 2])
  if (prizeList == null) return fail('赏品列表格式不正确')

  const exists = await findNormalVipRule(vipLevel)
  if (exists) return fail('VIP等級重複')

  const consumeLower = yuanToFen(body.consume_lower as number | string)
  const diyMaxConsume = yuanToFen(body.diy_max_consume as number | string)

  try {
    await checkVipLevelCanAdd(vipLevel, consumeLower)
    await addVipRule({
      vip_level: vipLevel,
      consume_lower: consumeLower,
      diy_max_consume: diyMaxConsume,
      icon: typeof body.icon === 'string' ? body.icon : '',
      day_points_exchange_num: dayPoints,
      daily_prize_list: dailyPrizeList,
      prize_list: prizeList,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof VipRuleAdminError) return fail(e.message)
    console.error('[addVipRule]', e)
    return fail('失败')
  }
}
