import { getKingPrizeGroupList, KingError } from '@/lib/client/king'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/king/getPrizeGroupList — 对齐 KingController::getPrizeGroupList（免登录）
export async function GET(request: Request) {
  const kingId = Number(new URL(request.url).searchParams.get('king_id') ?? 0)
  if (!Number.isInteger(kingId) || kingId < 1) return fail('魔王賞參數錯誤')

  try {
    const data = await getKingPrizeGroupList(kingId)
    return ok(data)
  } catch (error) {
    if (error instanceof KingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
