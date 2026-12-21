import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { setBadgeTop } from '@/lib/client/badge'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/user/setBadgeTop — 对齐 BadgeController::setBadgeTop（需登录）
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { badge_id?: unknown }
  try {
    body = await request.json()
  }
  catch {
    return fail('參數錯誤')
  }

  const badgeId = Number(body.badge_id)
  if (!Number.isInteger(badgeId) || badgeId < 1) return fail('頭銜參數錯誤')

  try {
    const okRes = await setBadgeTop(uid, badgeId)
    if (!okRes) return fail('操作失敗')
    return ok(null)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
