import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { markMessageRead } from '@/lib/client/message'
import { readJsonBody, isMissingParam } from '@/lib/client/request-body'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/global/messageRead — 1:1 迁移自 GlobalController::messageRead（需登录）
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
  if (isMissingParam(body.message_id)) return fail('消息ID格式錯誤')
  const messageId = Number(body.message_id)
  if (!Number.isInteger(messageId) || messageId < 1) return fail('消息ID格式錯誤')

  try {
    const marked = await markMessageRead(uid, messageId)
    if (!marked) return fail('消息不存在或已下架')
    return ok(null)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
