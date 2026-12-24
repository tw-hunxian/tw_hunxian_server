import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { editUserProfile, UserEditError } from '@/lib/client/user-edit'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/user/userEdit — 对齐 UserController::userEdit
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { nickname?: string, avatar?: string }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  try {
    await editUserProfile(uid, String(body.nickname ?? ''), String(body.avatar ?? ''))
    return ok(null)
  }
  catch (error) {
    if (error instanceof UserEditError) {
      console.error('[user/userEdit]', error.message)
      return fail(error.message)
    }
    console.error('[user/userEdit]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
