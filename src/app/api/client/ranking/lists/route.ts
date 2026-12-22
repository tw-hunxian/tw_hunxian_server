import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getRankingLists, RankingError } from '@/lib/client/ranking'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/ranking/lists — 对齐 RankingController::lists
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const masterId = Number(sp.get('master_id') ?? 0)
  const pageSize = Number(sp.get('page_size') ?? 20)
  const isPrev = Number(sp.get('is_prev') ?? 0)

  if (!Number.isInteger(masterId) || masterId < 1) return fail('參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) return fail('參數錯誤')
  if (![0, 1].includes(isPrev)) return fail('參數錯誤')

  let uid = 0
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (!(error instanceof ClientAuthError)) throw error
  }

  try {
    const data = await getRankingLists({ masterId, pageSize, isPrev, uid })
    return ok(data)
  }
  catch (error) {
    if (error instanceof RankingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
