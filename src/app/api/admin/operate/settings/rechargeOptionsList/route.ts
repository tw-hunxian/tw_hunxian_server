import { requireAdminAuth } from '@/lib/admin/auth'
import { getRechargeOptionsList } from '@/lib/admin/recharge-options'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/settings/rechargeOptionsList
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && !Number.isInteger(page)) return fail('起始页格式不正确')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('分页长度格式不正确')

  const data = await getRechargeOptionsList(page, limit)
  return ok(data)
}
