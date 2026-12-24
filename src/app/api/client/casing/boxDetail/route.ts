import { getCasingBoxLevelPrizeList, PrizeBagUnboxError } from '@/lib/client/prize-bag-unbox'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/casing/boxDetail — 箱中箱小箱子奖池预览（免登录）
export async function GET(request: Request) {
  const casingBoxId = Number(new URL(request.url).searchParams.get('casing_box_id') ?? 0)
  if (!Number.isInteger(casingBoxId) || casingBoxId < 1) return fail('小箱子參數錯誤')

  try {
    const data = await getCasingBoxLevelPrizeList(casingBoxId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof PrizeBagUnboxError) return fail(error.message)
    console.error('[casing/boxDetail]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
