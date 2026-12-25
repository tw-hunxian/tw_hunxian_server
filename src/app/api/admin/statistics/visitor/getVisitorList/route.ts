import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getVisitorList } from '@/lib/admin/visitor-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const page = Math.max(1, Number(searchParams.get('page') || 1) || 1)
  const limitRaw = Number(searchParams.get('limit') || 10) || 10
  const limit = Math.max(10, limitRaw)
  const ip = (searchParams.get('ip') || '').trim()
  if (ip && !/^\d{1,3}(\.\d{1,3}){3}$|^[0-9a-fA-F:]+$/.test(ip)) {
    return fail('IP格式错误')
  }

  const data = await getVisitorList({ page, limit, startDate, endDate, ip })
  return ok(data)
}
