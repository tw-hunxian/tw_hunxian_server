import { requireAdminAuth } from '@/lib/admin/auth'
import { getReimbursementList } from '@/lib/admin/reimbursement'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/reimbursement/getReimbursementList
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && (!Number.isInteger(page) || page < 1)) {
    return fail('分页格式有误')
  }
  if (limitRaw != null && limitRaw !== '' && (!Number.isInteger(limit) || limit < 10)) {
    return fail('分页长度格式有误')
  }

  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''
  const purpose = searchParams.get('input') ?? ''
  const name = searchParams.get('name') ?? ''
  const statusRaw = searchParams.get('status')
  let status: number | '' = ''
  if (statusRaw != null && statusRaw !== '') {
    const n = Number(statusRaw)
    if (![0, 1].includes(n)) return fail('状态格式不正确')
    status = n
  }

  const data = await getReimbursementList({
    page,
    limit,
    input: purpose,
    name,
    status,
    start_time: startTime,
    end_time: endTime,
  })
  return ok(data)
}
