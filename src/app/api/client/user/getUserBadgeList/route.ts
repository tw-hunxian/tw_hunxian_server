import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getUserBadgeList } from '@/lib/client/badge'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/user/getUserBadgeList — 对齐 BadgeController::getUserBadgeList（需登录）
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  try {
    const list = await getUserBadgeList(uid)
    return ok(list)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
