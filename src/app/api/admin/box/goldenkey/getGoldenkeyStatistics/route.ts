import { requireAdminAuth } from '@/lib/admin/auth'
import { getGoldenkeyStatistics } from '@/lib/admin/goldenkey-statistics'
import { GoldenkeyAdminError } from '@/lib/admin/goldenkey-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/goldenkey/getGoldenkeyStatistics — 对齐 GoldenkeyController::getGoldenkeyStatistics
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const goldenkeyId = Number(searchParams.get('goldenkey_id'))
  if (!Number.isInteger(goldenkeyId) || goldenkeyId < 1) return fail('钥匙赏 ID格式不正确')

  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  try {
    const data = await getGoldenkeyStatistics(goldenkeyId, startTime, endTime)
    return ok(data)
  } catch (e) {
    if (e instanceof GoldenkeyAdminError) return fail(e.message)
    console.error('[goldenkey/getGoldenkeyStatistics]', e)
    return fail('操作失败')
  }
}
