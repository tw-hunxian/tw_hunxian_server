import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getStagesTicketList } from '@/lib/admin/stages-ticket-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const uid = Number(searchParams.get('uid'))
  if (!Number.isInteger(uid) || uid < 1) return fail('用户参数错误')

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw === null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw === null || limitRaw === '' ? 20 : Number(limitRaw)
  if (!Number.isInteger(page) || page < 1) return fail('页码参数错误')
  if (!Number.isInteger(limit) || limit < 1) return fail('每页数量参数错误')

  const name = (searchParams.get('name') || '').trim()
  const data = await getStagesTicketList(page, limit, uid, name)
  return ok(data)
}
