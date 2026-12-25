import { requireAdminAuth } from '@/lib/admin/auth'
import { getBoutiqueList } from '@/lib/admin/boutique-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/settings/getBoutiqueList — 对齐 BoutiqueController::getBoutiqueList
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (!Number.isInteger(page)) return fail('分页格式有误')
  if (!Number.isInteger(limit)) return fail('分页长度格式有误')

  const levelCategoryKey = (searchParams.get('level_category_key') || '').trim()
  const filterLevel = (searchParams.get('filter_level') || '').trim()

  const data = await getBoutiqueList({
    page,
    limit,
    levelCategoryKey,
    filterLevel,
  })
  return ok(data)
}
