import { requireAdminAuth } from '@/lib/admin/auth'
import {
  BoxActivityAdminError,
  editBoxActivity,
  type BoxActivityWriteParams,
  type RewardInput,
} from '@/lib/admin/box-activity-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

function parseWriteBody(body: Record<string, unknown>): { ok: true, data: BoxActivityWriteParams } | { ok: false, msg: string } {
  const name = typeof body.name === 'string' ? body.name : ''
  if (!name) return { ok: false, msg: '名称格式不正确' }

  const boxType = Number(body.box_type)
  if (![1, 5].includes(boxType)) return { ok: false, msg: '盒子类型格式不正确' }

  const rewardType = Number(body.reward_type)
  if (![1, 2, 3, 4, 5].includes(rewardType)) return { ok: false, msg: '奖励类型格式不正确' }

  const isRelease = Number(body.is_release)
  if (!Number.isInteger(isRelease)) return { ok: false, msg: '显示状态格式不正确' }

  if (!Array.isArray(body.box_list) || body.box_list.length === 0) {
    return { ok: false, msg: '盒子列表格式不正确' }
  }
  const boxList = body.box_list.map((v) => Number(v))
  if (boxList.some((id) => !Number.isInteger(id) || id < 1)) {
    return { ok: false, msg: '盒子列表格式不正确' }
  }

  if (!Array.isArray(body.reward_list) || body.reward_list.length === 0) {
    return { ok: false, msg: '奖励列表格式不正确' }
  }
  const rewardList: RewardInput[] = []
  for (const item of body.reward_list) {
    if (!item || typeof item !== 'object') return { ok: false, msg: '奖励列表格式不正确' }
    const r = item as Record<string, unknown>
    const rewardCondition = Number(r.reward_condition)
    const rewardValue = Number(r.reward_value)
    const maxRewardNum = Number(r.max_reward_num)
    if (!Number.isInteger(rewardCondition) || !Number.isFinite(rewardValue) || !Number.isInteger(maxRewardNum)) {
      return { ok: false, msg: '奖励列表格式不正确' }
    }
    const row: RewardInput = {
      reward_condition: rewardCondition,
      reward_value: rewardValue,
      max_reward_num: maxRewardNum,
    }
    if (r.num !== undefined && r.num !== null && r.num !== '') {
      const n = Number(r.num)
      if (!Number.isInteger(n)) return { ok: false, msg: '奖励列表格式不正确' }
      row.num = n
    }
    if (r.coherent_num !== undefined && r.coherent_num !== null && r.coherent_num !== '') {
      const n = Number(r.coherent_num)
      if (!Number.isInteger(n) || n < 30) return { ok: false, msg: '奖励列表格式不正确' }
      row.coherent_num = n
    }
    rewardList.push(row)
  }

  const data: BoxActivityWriteParams = {
    name,
    box_type: boxType,
    reward_type: rewardType,
    is_release: isRelease,
    box_list: boxList,
    reward_list: rewardList,
  }
  if (typeof body.icon === 'string') data.icon = body.icon
  if (body.reward_coin_type !== undefined && body.reward_coin_type !== null && body.reward_coin_type !== '') {
    const coinType = Number(body.reward_coin_type)
    if (!Number.isInteger(coinType)) return { ok: false, msg: '奖励币种格式不正确' }
    data.reward_coin_type = coinType
  }
  return { ok: true, data }
}

// POST /api/admin/operate/marketing/editBoxActivity — 对齐 BoxActivityController::editBoxActivity
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const boxActivityId = Number(body.box_activity_id)
  if (!Number.isInteger(boxActivityId) || boxActivityId < 1) return fail('参数错误')

  const parsed = parseWriteBody(body)
  if (!parsed.ok) return fail(parsed.msg)

  try {
    await editBoxActivity(boxActivityId, parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof BoxActivityAdminError) return fail(e.message)
    console.error('[editBoxActivity]', e)
    return fail('失败')
  }
}
