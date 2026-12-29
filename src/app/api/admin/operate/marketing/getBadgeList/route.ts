import { requireAdminAuth } from '@/lib/admin/auth'
import { getBadgeList } from '@/lib/admin/badge'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getBadgeList — 对齐 BadgeController::lists
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const title = (searchParams.get('title') ?? '').trim()
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const attrTypeRaw = searchParams.get('attr_type')

  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && !Number.isInteger(page)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('分页长度格式有误')

  let attrType: number | '' = ''
  if (attrTypeRaw != null && attrTypeRaw !== '') {
    attrType = Number(attrTypeRaw)
    if (!Number.isInteger(attrType)) return fail('属性类型不能为空')
  }

  // 旧 attr_son_type 默认 0，is_null 分支常态不触发，故不参与筛选

  const data = await getBadgeList({ page, limit, title, attrType })
  return ok(data)
}
