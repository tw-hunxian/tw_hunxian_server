import { fail, ok } from '@/lib/response'
import { fetchNewUsers, isValidYmd } from '@/lib/admin/home'
import { requireAdminAuth } from '@/lib/admin/auth'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response
  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('startDate') || '').trim()
  const endDate = (searchParams.get('endDate') || '').trim()
  if (!isValidYmd(startDate) || !isValidYmd(endDate)) {
    return fail('startDate / endDate 必填且格式为 YYYY-MM-DD')
  }
  if (startDate > endDate) {
    return fail('startDate 不能大于 endDate')
  }
  const data = await fetchNewUsers(startDate, endDate)
  return ok(data)
}
