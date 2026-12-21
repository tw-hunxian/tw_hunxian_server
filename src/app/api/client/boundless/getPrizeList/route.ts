import { BoundlessError, getBoundlessPrizeList } from '@/lib/client/boundless'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/boundless/getPrizeList — 对齐 BoundlessController::getPrizeList（免登录）
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const boundlessId = Number(sp.get('boundless_id') ?? 0)
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 20)
  const levelRaw = sp.get('level')
  const level = levelRaw == null || levelRaw === '' ? -1 : Number(levelRaw)
  const scale = Number(sp.get('scale') ?? 0)
  if (!Number.isInteger(boundlessId) || boundlessId < 1) return fail('無限賞參數錯誤')

  try {
    const data = await getBoundlessPrizeList({ page, pageSize, boundlessId, level, scale })
    return ok(data)
  } catch (error) {
    if (error instanceof BoundlessError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
