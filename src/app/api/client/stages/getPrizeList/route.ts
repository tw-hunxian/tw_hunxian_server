import { getStagesPrizeList, StagesError } from '@/lib/client/stages'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/stages/getPrizeList — 免登录
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const stagesBarrierId = Number(sp.get('stages_barrier_id') ?? 0)
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 20)
  const level = Number(sp.get('level') ?? -1)
  const scale = Number(sp.get('scale') ?? 0)

  if (!Number.isInteger(stagesBarrierId) || stagesBarrierId < 1) return fail('關卡參數錯誤')
  if (!Number.isInteger(page) || page < 1) return fail('頁碼參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 50) return fail('分頁參數錯誤')

  try {
    const data = await getStagesPrizeList({
      page,
      pageSize,
      stagesBarrierId,
      level: Number.isFinite(level) ? level : -1,
      scale: Number.isFinite(scale) ? scale : 0,
    })
    return ok(data)
  }
  catch (error) {
    if (error instanceof StagesError) return fail(error.message)
    console.error('[stages/getPrizeList]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
