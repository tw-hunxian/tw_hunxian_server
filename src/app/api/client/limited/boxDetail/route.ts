import { getLimitedBoxDetail, LimitedError } from '@/lib/client/limited'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/limited/boxDetail
export async function GET(request: Request) {
  const limitedBoxId = Number(new URL(request.url).searchParams.get('limited_box_id') ?? 0)
  if (!Number.isInteger(limitedBoxId) || limitedBoxId < 1) return fail('箱子參數錯誤')

  try {
    const data = await getLimitedBoxDetail(limitedBoxId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof LimitedError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
