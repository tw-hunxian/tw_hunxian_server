import { CasingError, getCasingPrizeGroupList } from '@/lib/client/casing'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/casing/getPrizeGroupList — 对齐 CasingController::getPrizeGroupList（免登录）
export async function GET(request: Request) {
  const casingId = Number(new URL(request.url).searchParams.get('casing_id') ?? 0)
  if (!Number.isInteger(casingId) || casingId < 1) return fail('盒中盒參數錯誤')

  try {
    const data = await getCasingPrizeGroupList(casingId)
    return ok(data)
  } catch (error) {
    if (error instanceof CasingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
