import { CasingError, getCasingPrizeList } from '@/lib/client/casing'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/casing/getPrizeList — 对齐 CasingController::getPrizeList（免登录）
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const casingId = Number(sp.get('casing_id') ?? 0)
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 20)
  const levelRaw = sp.get('level')
  const level = levelRaw == null || levelRaw === '' ? -1 : Number(levelRaw)
  const scale = Number(sp.get('scale') ?? 0)
  if (!Number.isInteger(casingId) || casingId < 1) return fail('盒中盒參數錯誤')

  try {
    const data = await getCasingPrizeList({ page, pageSize, casingId, level, scale })
    return ok(data)
  } catch (error) {
    if (error instanceof CasingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
