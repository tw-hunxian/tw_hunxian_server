import { getApiMonopolyGridDetail, MonopolyError } from '@/lib/client/monopoly'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/monopoly/getGridDetail
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const monopolyId = Number(searchParams.get('monopoly_id'))
  const gridNum = Number(searchParams.get('grid_num'))
  if (!Number.isInteger(monopolyId) || monopolyId < 0) return fail('活動參數錯誤')
  if (!Number.isInteger(gridNum) || gridNum < 0) return fail('格子參數錯誤')

  try {
    const data = await getApiMonopolyGridDetail(monopolyId, gridNum)
    return ok(data)
  }
  catch (error) {
    if (error instanceof MonopolyError) {
      console.error('[monopoly/getGridDetail]', error.message)
      return fail(error.message)
    }
    console.error('[monopoly/getGridDetail]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
