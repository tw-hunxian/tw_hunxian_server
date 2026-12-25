import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getStagesTicket } from '@/lib/admin/stages-ticket-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw === null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw === null || limitRaw === '' ? 20 : Number(limitRaw)
  if (!Number.isInteger(page) || page < 1) return fail('页码参数错误')
  if (!Number.isInteger(limit) || limit < 1) return fail('每页数量参数错误')

  const name = (searchParams.get('name') || '').trim()
  const code = (searchParams.get('code') || '').trim()
  const data = await getStagesTicket(page, limit, name, code)
  return ok(data)
}
