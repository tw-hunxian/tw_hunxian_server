import { requireAdminAuth } from '@/lib/admin/auth'
import { editFlowRanking, FlowRankingAdminError, type FlowRewardItem } from '@/lib/admin/flow-ranking'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

function isDatetime(s: string) {
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)
}

function parseRewardList(raw: unknown): FlowRewardItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const list: FlowRewardItem[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null
    const row = item as Record<string, unknown>
    const rankingNum = Number(row.ranking_num)
    const rewardType = Number(row.reward_type)
    if (!Number.isInteger(rankingNum) || rankingNum < 1) return null
    if (![2, 3, 4].includes(rewardType)) return null
    if (row.reward_value == null || row.reward_value === '' || Number.isNaN(Number(row.reward_value))) return null
    let rewardCoinType: number | undefined
    if (row.reward_coin_type != null && row.reward_coin_type !== '') {
      rewardCoinType = Number(row.reward_coin_type)
      if (![1, 3].includes(rewardCoinType)) return null
    }
    let num: number | undefined
    if (row.num != null && row.num !== '') {
      num = Number(row.num)
      if (!Number.isInteger(num) || num < 1) return null
    }
    list.push({
      ranking_num: rankingNum,
      reward_type: rewardType,
      reward_coin_type: rewardCoinType,
      reward_value: row.reward_value as number | string,
      num,
    })
  }
  return list
}

// POST /api/admin/operate/marketing/editFlowRanking — 对齐 FlowRankingController::editFlowRanking
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const flowRankingId = Number(body.flow_ranking_id)
  const title = typeof body.title === 'string' ? body.title : ''
  const startTime = typeof body.start_time === 'string' ? body.start_time : ''
  const endTime = typeof body.end_time === 'string' ? body.end_time : ''
  const isRelease = Number(body.is_release)
  const rewardList = parseRewardList(body.reward_list)

  if (body.flow_ranking_id == null || !Number.isInteger(flowRankingId) || flowRankingId < 1) {
    return fail('主键ID格式不正确')
  }
  if (!title || typeof body.title !== 'string') return fail('标题格式不正确')
  if (!startTime || !isDatetime(startTime)) return fail('start_time 格式错误')
  if (!endTime || !isDatetime(endTime)) return fail('end_time 格式错误')
  if (body.is_release == null || ![0, 1].includes(isRelease)) return fail('显示状态格式不正确')
  if (!rewardList) return fail('奖励列表格式不正确')

  try {
    await editFlowRanking({
      flow_ranking_id: flowRankingId,
      title,
      start_time: startTime,
      end_time: endTime,
      is_release: isRelease,
      reward_list: rewardList,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof FlowRankingAdminError) return fail(e.message)
    console.error('[editFlowRanking]', e)
    return fail('失败')
  }
}
