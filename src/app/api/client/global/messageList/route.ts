import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getMessageList } from '@/lib/client/message'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/global/messageList — 1:1 迁移自 GlobalController::messageList（需登录）
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    // 鉴权失败统一 401，与 userInfo 保持一致
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const params = new URL(request.url).searchParams
  const page = Number(params.get('page') ?? 1)
  const pageSize = Number(params.get('page_size') ?? 20)
  if (!Number.isInteger(page) || page < 1) return fail('頁碼參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 5 || pageSize > 50) return fail('每頁條數參數錯誤')

  try {
    return ok(await getMessageList(uid, page, pageSize))
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
