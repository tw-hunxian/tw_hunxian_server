import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getKingDetail, KingError } from '@/lib/client/king'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/king/detail — 对齐 KingController::detail（免登录；登录可读免费抽）
export async function GET(request: Request) {
  const kingId = Number(new URL(request.url).searchParams.get('king_id') ?? 0)
  if (!Number.isInteger(kingId) || kingId < 1) return fail('魔王賞參數錯誤')

  let uid = 0
  try {
    uid = await requireLoginUid(request)
  } catch (error) {
    if (!(error instanceof ClientAuthError)) throw error
  }

  try {
    const data = await getKingDetail(kingId, uid)
    return ok(data)
  } catch (error) {
    if (error instanceof KingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
