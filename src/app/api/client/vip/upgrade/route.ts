import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { upgradeVip, VipUpgradeError } from '@/lib/client/vip-upgrade'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/vip/upgrade — 对齐 VipController::upgrade
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { vip_level_id?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const vipLevelId = Number(body.vip_level_id)
  if (!Number.isInteger(vipLevelId) || vipLevelId < 1) return fail('參數錯誤')

  try {
    await upgradeVip(uid, vipLevelId)
    return ok(null)
  }
  catch (error) {
    if (error instanceof VipUpgradeError) return fail(error.message)
    console.error('[vip/upgrade]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
