import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { receiveVipLevelReward, VipUpgradeError } from '@/lib/client/vip-upgrade'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/vip/receiveLevelReward — 对齐 VipController::receiveLevelReward
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { vip_level?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const vipLevel = Number(body.vip_level)
  if (!Number.isInteger(vipLevel) || vipLevel < 1) return fail('參數錯誤')

  try {
    const data = await receiveVipLevelReward(uid, vipLevel)
    return ok(data)
  }
  catch (error) {
    if (error instanceof VipUpgradeError) return fail(error.message)
    console.error('[vip/receiveLevelReward]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
