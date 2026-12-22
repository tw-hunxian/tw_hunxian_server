import { TouchError, getPrizeGroupList } from '@/lib/client/touch'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/touch/getPrizeGroupList — 对齐 TouchController::getPrizeGroupList（免登录）
export async function GET(request: Request) {
  const touchId = Number(new URL(request.url).searchParams.get('touch_id') ?? 0)
  if (!Number.isInteger(touchId) || touchId < 1) return fail('對對碰參數錯誤')

  try {
    const data = await getPrizeGroupList(touchId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof TouchError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
