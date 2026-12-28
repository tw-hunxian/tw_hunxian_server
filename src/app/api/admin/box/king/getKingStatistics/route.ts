import { requireAdminAuth } from '@/lib/admin/auth'
import { getKingStatistics } from '@/lib/admin/king-statistics'
import { KING_NAME, KingAdminError } from '@/lib/admin/king-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/king/getKingStatistics — 对齐 KingController::getKingStatistics
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const kingId = Number(searchParams.get('king_id'))
  if (!Number.isInteger(kingId) || kingId < 1) return fail(`${KING_NAME} ID格式不正确`)

  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  try {
    const data = await getKingStatistics(kingId, startTime, endTime)
    return ok(data)
  } catch (e) {
    if (e instanceof KingAdminError) return fail(e.message)
    console.error('[king/getKingStatistics]', e)
    return fail('操作失败')
  }
}
