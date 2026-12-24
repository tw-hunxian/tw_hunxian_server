import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { BindInviteCodeError, bindInviteCode } from '@/lib/client/bind-invite-code'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/user/bindInviteCode
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { invite_code?: string }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const inviteCode = String(body.invite_code ?? '').trim()
  if (!inviteCode) return fail('請輸入兌換碼')

  try {
    await bindInviteCode(uid, inviteCode)
    return ok(null)
  }
  catch (error) {
    if (error instanceof BindInviteCodeError) return fail(error.message)
    console.error('[user/bindInviteCode]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
