import { getLimitedPrizeList, LimitedError } from '@/lib/client/limited'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/limited/getPrizeList — 1:1 迁移自 LimitedController::getPrizeList（免登录）
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const limitedId = Number(sp.get('limited_id') ?? 0)
  const limitedBoxId = Number(sp.get('limited_box_id') ?? 0)
  const scale = Number(sp.get('scale') ?? 0)
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 20)

  if (!Number.isInteger(limitedId) || limitedId < 1) return fail('一番賞參數錯誤')
  if (limitedBoxId && (!Number.isInteger(limitedBoxId) || limitedBoxId < 1)) return fail('箱子參數錯誤')
  if (scale && !Number.isInteger(scale)) return fail('參數錯誤')
  if (!Number.isInteger(page) || page < 1) return fail('參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 1) return fail('參數錯誤')

  try {
    const data = await getLimitedPrizeList({
      page,
      pageSize,
      limitedId,
      limitedBoxId: limitedBoxId > 0 ? limitedBoxId : 0,
      scale: scale > 0 ? scale : 0,
    })
    return ok(data)
  }
  catch (error) {
    if (error instanceof LimitedError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
