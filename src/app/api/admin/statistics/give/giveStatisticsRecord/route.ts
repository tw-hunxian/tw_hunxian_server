import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { giveBoxCoinStatisticsRecord, giveStatisticsRecord } from '@/lib/admin/give-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const page = Math.max(1, Number(searchParams.get('page') || 1) || 1)
  const limit = Math.max(1, Number(searchParams.get('limit') || 10) || 10)
  const code = (searchParams.get('code') || '').trim()
  const coinType = Number(searchParams.get('coin_type') || 1)
  if (![1, 3].includes(coinType)) return fail('参数错误')
  const adminId = searchParams.get('admin_id') || ''
  if (adminId && (!Number.isInteger(Number(adminId)) || Number(adminId) < 1)) {
    return fail('管理员参数错误')
  }

  const f = { code, adminId, startDate, endDate }
  const data = coinType === 3
    ? await giveBoxCoinStatisticsRecord(page, limit, f)
    : await giveStatisticsRecord(page, limit, f)
  return ok(data)
}
