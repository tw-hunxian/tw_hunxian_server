import { requireAdminAuth } from '@/lib/admin/auth'
import { getRuleList } from '@/lib/admin/milk-subsidy-rule'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/subsidy/getRuleList
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 10 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && (!Number.isInteger(page) || page < 1)) return fail('page 格式不正确')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('limit 格式不正确')

  const type = Number(searchParams.get('type'))
  if (!Number.isInteger(type) || type < 1 || type > 4) return fail('奶补规则格式不正确')

  const data = await getRuleList(page, limit, type)
  return ok(data)
}
