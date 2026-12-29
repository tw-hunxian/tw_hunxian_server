import { requireAdminAuth } from '@/lib/admin/auth'
import { editSeason, SeasonAdminError, type SeasonRewardInput } from '@/lib/admin/season-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/editSeason — 对齐 SeasonController::edit
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const seasonId = Number(body.season_id)
  const title = typeof body.title === 'string' ? body.title : ''
  const startTime = typeof body.start_time === 'string' ? body.start_time : ''
  const endTime = typeof body.end_time === 'string' ? body.end_time : ''
  const rewardList = Array.isArray(body.reward_list) ? (body.reward_list as SeasonRewardInput[]) : null

  if (!Number.isInteger(seasonId) || seasonId < 1) return fail('赛季ID格式有误')
  if (!title) return fail('标题格式有误')
  if (!startTime) return fail('赛季开始时间格式有误')
  if (!endTime) return fail('赛季结束时间格式有误')
  if (!rewardList || rewardList.length === 0) return fail('奖励列表格式有误')

  try {
    await editSeason({
      season_id: seasonId,
      title,
      start_time: startTime,
      end_time: endTime,
      reward_list: rewardList,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof SeasonAdminError) return fail(e.message)
    console.error('[editSeason]', e)
    return fail('失败')
  }
}
