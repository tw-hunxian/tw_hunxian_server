import { requireAdminAuth } from '@/lib/admin/auth'
import {
  BoxActivityAdminError,
  boxActivityProfitHandle,
  type RewardInput,
} from '@/lib/admin/box-activity-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

function parseRewardList(raw: unknown): RewardInput[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const list: RewardInput[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null
    const r = item as Record<string, unknown>
    const rewardCondition = Number(r.reward_condition)
    const rewardValue = Number(r.reward_value)
    const maxRewardNum = Number(r.max_reward_num)
    if (!Number.isInteger(rewardCondition) || !Number.isFinite(rewardValue) || !Number.isInteger(maxRewardNum)) {
      return null
    }
    const row: RewardInput = {
      reward_condition: rewardCondition,
      reward_value: rewardValue,
      max_reward_num: maxRewardNum,
    }
    if (r.num !== undefined && r.num !== null && r.num !== '') {
      const n = Number(r.num)
      if (!Number.isInteger(n)) return null
      row.num = n
    }
    list.push(row)
  }
  return list
}

// POST /api/admin/operate/marketing/computeBoxActivityProfit — 对齐 BoxActivityController::computeBoxActivityProfit
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const boxType = Number(body.box_type)
  if (![1, 5].includes(boxType)) return fail('盒子类型格式不正确')

  const rewardType = Number(body.reward_type)
  if (![1, 2, 3, 4, 5].includes(rewardType)) return fail('奖励类型格式不正确')

  if (!Array.isArray(body.box_list) || body.box_list.length === 0) return fail('盒子列表格式不正确')
  const boxList = body.box_list.map((v) => Number(v))
  if (boxList.some((id) => !Number.isInteger(id) || id < 1)) return fail('盒子列表格式不正确')

  const rewardList = parseRewardList(body.reward_list)
  if (!rewardList) return fail('奖励列表格式不正确')

  try {
    const data = await boxActivityProfitHandle(boxType, rewardType, boxList, rewardList)
    return ok(data)
  } catch (e) {
    if (e instanceof BoxActivityAdminError) return fail(e.message)
    console.error('[computeBoxActivityProfit]', e)
    return fail('失败')
  }
}
