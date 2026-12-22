import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { readJsonBody } from '@/lib/client/request-body'
import { receiveSingleDailyReward, VipDailyError } from '@/lib/client/vip-daily'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/vip/receiveSingleDailyReward
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const body = await readJsonBody(request)
  const vipDailyRewardId = Number(body.vip_daily_reward_id)
  if (!Number.isInteger(vipDailyRewardId) || vipDailyRewardId < 1) return fail('參數錯誤')

  try {
    await receiveSingleDailyReward(uid, vipDailyRewardId)
    return ok(null)
  }
  catch (error) {
    if (error instanceof VipDailyError) return fail(error.message)
    console.error('[vip/receiveSingleDailyReward]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
