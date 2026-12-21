import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getKingRanking, KingError } from '@/lib/client/king'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/king/ranking — 对齐 KingController::ranking
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const kingId = Number(sp.get('king_id') ?? 0)
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 20)
  if (!Number.isInteger(kingId) || kingId < 1) return fail('魔王賞參數錯誤')

  let uid = 0
  try {
    uid = await requireLoginUid(request)
  } catch (error) {
    if (!(error instanceof ClientAuthError)) throw error
  }

  try {
    const data = await getKingRanking({ page, pageSize, kingId, uid })
    return ok(data)
  } catch (error) {
    if (error instanceof KingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
