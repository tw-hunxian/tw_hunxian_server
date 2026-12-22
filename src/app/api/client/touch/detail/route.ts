import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { TouchError, getTouchDetail } from '@/lib/client/touch'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/touch/detail — 对齐 TouchController::detail（免登录；登录可读免费抽/未完成局）
export async function GET(request: Request) {
  const touchId = Number(new URL(request.url).searchParams.get('touch_id') ?? 0)
  if (!Number.isInteger(touchId) || touchId < 1) return fail('對對碰參數錯誤')

  let uid = 0
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (!(error instanceof ClientAuthError)) throw error
  }

  try {
    const data = await getTouchDetail(touchId, uid)
    return ok(data)
  }
  catch (error) {
    if (error instanceof TouchError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
