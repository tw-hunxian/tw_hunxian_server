import { requireAdminAuth } from '@/lib/admin/auth'
import { getBoundlessStatistics } from '@/lib/admin/boundless-statistics'
import { BoundlessAdminError } from '@/lib/admin/boundless-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/boundless/getBoundlessStatistics — 对齐 BoundlessController::getBoundlessStatistics
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const boundlessId = Number(searchParams.get('boundless_id'))
  if (!Number.isInteger(boundlessId) || boundlessId < 1) return fail('无限赏 ID格式不正确')

  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  try {
    const data = await getBoundlessStatistics(boundlessId, startTime, endTime)
    return ok(data)
  } catch (e) {
    if (e instanceof BoundlessAdminError) return fail(e.message)
    console.error('[boundless/getBoundlessStatistics]', e)
    return fail('操作失败')
  }
}
