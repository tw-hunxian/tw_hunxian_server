import { requireAdminAuth } from '@/lib/admin/auth'
import { getBoxList } from '@/lib/admin/ad'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/ad/getBoxList — 对齐 GlobalController::getBoxList
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && (!Number.isInteger(page) || page < 1)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && (!Number.isInteger(limit) || limit < 1 || limit > 100)) {
    return fail('分页长度格式有误')
  }
  const name = searchParams.get('name')
  if (name != null && typeof name !== 'string') return fail('名称格式不正确')

  const data = await getBoxList({ page, limit, name: (name ?? '').trim() })
  return ok(data)
}
