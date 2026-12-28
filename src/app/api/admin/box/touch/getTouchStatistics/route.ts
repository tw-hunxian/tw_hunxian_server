import { requireAdminAuth } from '@/lib/admin/auth'
import { getTouchStatistics } from '@/lib/admin/touch-statistics'
import { TouchAdminError, TOUCH_NAME } from '@/lib/admin/touch-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/touch/getTouchStatistics — 对齐 TouchController::getTouchStatistics
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const touchId = Number(searchParams.get('touch_id'))
  if (!Number.isInteger(touchId) || touchId < 1) return fail(`${TOUCH_NAME} ID格式不正确`)

  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  try {
    const data = await getTouchStatistics(touchId, startTime, endTime)
    return ok(data)
  } catch (e) {
    if (e instanceof TouchAdminError) return fail(e.message)
    console.error('[touch/getTouchStatistics]', e)
    return fail('操作失败')
  }
}
