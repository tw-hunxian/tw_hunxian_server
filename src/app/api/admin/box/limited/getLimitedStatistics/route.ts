import { requireAdminAuth } from '@/lib/admin/auth'
import { getLimitedStatistics } from '@/lib/admin/limited-statistics'
import { LimitedAdminError } from '@/lib/admin/limited-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/limited/getLimitedStatistics — 对齐 LimitedController::getLimitedStatistics
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const limitedId = Number(searchParams.get('limited_id'))
  if (!Number.isInteger(limitedId) || limitedId < 1) return fail('一番赏 ID格式不正确')

  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''

  try {
    const data = await getLimitedStatistics(limitedId, startTime, endTime)
    return ok(data)
  } catch (e) {
    if (e instanceof LimitedAdminError) return fail(e.message)
    console.error('[limited/getLimitedStatistics]', e)
    return fail('操作失败')
  }
}
