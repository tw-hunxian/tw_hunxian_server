import { requireAdminAuth } from '@/lib/admin/auth'
import { getCasingStatistics } from '@/lib/admin/casing-statistics'
import { CasingAdminError } from '@/lib/admin/casing-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/casing/getCasingStatistics — 对齐 CasingController::getCasingStatistics
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const casingId = Number(searchParams.get('casing_id'))
  if (!Number.isInteger(casingId) || casingId < 1) return fail('箱子赏 ID格式不正确')

  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  try {
    const data = await getCasingStatistics(casingId, startTime, endTime)
    return ok(data)
  } catch (e) {
    if (e instanceof CasingAdminError) return fail(e.message)
    console.error('[casing/getCasingStatistics]', e)
    return fail('操作失败')
  }
}
