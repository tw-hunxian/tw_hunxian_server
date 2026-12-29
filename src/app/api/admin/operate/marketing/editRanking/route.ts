import { requireAdminAuth } from '@/lib/admin/auth'
import { editRanking, RankingAdminError } from '@/lib/admin/ranking'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

function isDatetime(s: string) {
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)
}

// POST /api/admin/operate/marketing/editRanking — 对齐 RankingController::editRanking
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const rankingId = Number(body.ranking_id)
  const title = typeof body.title === 'string' ? body.title : ''
  const masterId = Number(body.master_id)
  const rewardType = Number(body.reward_type)
  const rewardValue = body.reward_value
  const startTime = typeof body.start_time === 'string' ? body.start_time : ''
  const endTime = typeof body.end_time === 'string' ? body.end_time : ''
  const isRelease = Number(body.is_release)

  if (body.ranking_id == null || !Number.isInteger(rankingId) || rankingId < 1) return fail('ranking_id格式不正确')
  if (!title || typeof body.title !== 'string') return fail('标题格式不正确')
  if (body.master_id == null || !Number.isInteger(masterId) || masterId < 1) return fail('参数有误')
  if (body.reward_type == null || ![2, 3, 4].includes(rewardType)) return fail('奖励类型格式不正确')
  if (body.reward_value == null || body.reward_value === '' || Number.isNaN(Number(rewardValue))) {
    return fail('参数有误')
  }
  if (!startTime || !isDatetime(startTime)) return fail('start_time 格式错误')
  if (!endTime || !isDatetime(endTime)) return fail('end_time 格式错误')
  if (body.is_release == null || ![0, 1].includes(isRelease)) return fail('显示状态格式不正确')

  let rewardCoinType: number | undefined
  if (body.reward_coin_type != null && body.reward_coin_type !== '') {
    rewardCoinType = Number(body.reward_coin_type)
    if (![1, 3].includes(rewardCoinType)) return fail('奖励币种格式有误')
  }
  let num: number | undefined
  if (body.num != null && body.num !== '') {
    num = Number(body.num)
    if (!Number.isInteger(num) || num < 1) return fail('参数有误')
  }

  try {
    await editRanking({
      ranking_id: rankingId,
      title,
      master_id: masterId,
      reward_type: rewardType,
      reward_coin_type: rewardCoinType,
      reward_value: rewardValue as number | string,
      num,
      start_time: startTime,
      end_time: endTime,
      is_release: isRelease,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof RankingAdminError) return fail(e.message)
    console.error('[editRanking]', e)
    return fail('失败')
  }
}
