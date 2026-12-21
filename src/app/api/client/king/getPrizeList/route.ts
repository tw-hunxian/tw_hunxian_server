import { getKingPrizeList, KingError } from '@/lib/client/king'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/king/getPrizeList — 对齐 KingController::getPrizeList（免登录）
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const kingId = Number(sp.get('king_id') ?? 0)
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 20)
  const levelRaw = sp.get('level')
  const level = levelRaw == null || levelRaw === '' ? -1 : Number(levelRaw)
  if (!Number.isInteger(kingId) || kingId < 1) return fail('魔王賞參數錯誤')

  try {
    const data = await getKingPrizeList({ page, pageSize, kingId, level })
    return ok(data)
  } catch (error) {
    if (error instanceof KingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
