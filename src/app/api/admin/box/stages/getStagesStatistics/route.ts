import { requireAdminAuth } from '@/lib/admin/auth'
import { getStagesStatistics } from '@/lib/admin/stages-statistics'
import { StagesAdminError } from '@/lib/admin/stages-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/stages/getStagesStatistics — 对齐 StagesController::getStagesStatistics
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const stagesId = Number(searchParams.get('stages_id'))
  if (!Number.isInteger(stagesId) || stagesId < 1) return fail('闯关 ID格式不正确')

  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  try {
    const data = await getStagesStatistics(stagesId, startTime, endTime)
    return ok(data)
  } catch (e) {
    if (e instanceof StagesAdminError) return fail(e.message)
    console.error('[stages/getStagesStatistics]', e)
    return fail('操作失败')
  }
}
