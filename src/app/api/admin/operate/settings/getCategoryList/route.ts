import { requireAdminAuth } from '@/lib/admin/auth'
import { getCategoryList } from '@/lib/admin/box-category'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/settings/getCategoryList
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && !Number.isInteger(page)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('分页长度格式有误')

  const pid = Number(searchParams.get('pid'))
  if (!Number.isInteger(pid) || pid < 1) return fail('请选择所属玩法')

  const name = searchParams.get('name') ?? ''
  const data = await getCategoryList(pid, page, limit, name)
  return ok(data)
}
