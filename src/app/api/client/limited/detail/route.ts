import { getLimitedDetail, LimitedError } from '@/lib/client/limited'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/limited/detail — 对齐 LimitedController::detail
export async function GET(request: Request) {
  const limitedId = Number(new URL(request.url).searchParams.get('limited_id') ?? 0)
  if (!Number.isInteger(limitedId) || limitedId < 1) return fail('一番賞參數錯誤')

  try {
    const data = await getLimitedDetail(limitedId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof LimitedError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
