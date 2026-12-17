import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getUnreadCount } from '@/lib/client/message'
import { ok, fail } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/global/unreadMsgCount — 1:1 迁移自 GlobalController::unreadMsgCount（免登录）
// 未登录或 token 失效时视为 0 未读，不报错（与旧版 skipVerify 行为一致）
export async function GET(request: Request) {
  let uid = 0
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (!(error instanceof ClientAuthError)) return fail('系統繁忙,請稍後重試')
  }

  try {
    const unreadCount = uid ? await getUnreadCount(uid) : 0
    return ok({ unread_count: unreadCount })
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
