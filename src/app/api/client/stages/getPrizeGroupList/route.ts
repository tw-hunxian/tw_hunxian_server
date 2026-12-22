import { getStagesPrizeGroupList, StagesError } from '@/lib/client/stages'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/stages/getPrizeGroupList — 免登录
export async function GET(request: Request) {
  const stagesBarrierId = Number(new URL(request.url).searchParams.get('stages_barrier_id') ?? 0)
  if (!Number.isInteger(stagesBarrierId) || stagesBarrierId < 1) return fail('關卡參數錯誤')

  try {
    const data = await getStagesPrizeGroupList(stagesBarrierId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof StagesError) return fail(error.message)
    console.error('[stages/getPrizeGroupList]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
