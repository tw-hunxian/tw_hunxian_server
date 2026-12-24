import { fail, ok } from '@/lib/response'
import { fetchAllOrderData, isValidYmd } from '@/lib/admin/home'
import { requireAdminAuth } from '@/lib/admin/auth'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response
  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!isValidYmd(startDate) || !isValidYmd(endDate)) {
    return fail('start_date / end_date 必填且格式为 YYYY-MM-DD')
  }
  if (startDate > endDate) {
    return fail('start_date 不能大于 end_date')
  }
  const data = await fetchAllOrderData(startDate, endDate)
  return ok(data)
}
