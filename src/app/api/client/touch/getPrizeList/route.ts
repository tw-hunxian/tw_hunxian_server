import { TouchError, getPrizeList } from '@/lib/client/touch'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/touch/getPrizeList — 对齐 TouchController::getPrizeList（免登录）
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const touchId = Number(sp.get('touch_id') ?? 0)
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 20)
  const touchNumRaw = sp.get('touch_num')
  const touchNum = touchNumRaw == null || touchNumRaw === '' ? -1 : Number(touchNumRaw)
  const scale = Number(sp.get('scale') ?? 0)
  if (!Number.isInteger(touchId) || touchId < 1) return fail('對對碰參數錯誤')

  try {
    const data = await getPrizeList({ page, pageSize, touchId, touchNum, scale })
    return ok(data)
  }
  catch (error) {
    if (error instanceof TouchError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
