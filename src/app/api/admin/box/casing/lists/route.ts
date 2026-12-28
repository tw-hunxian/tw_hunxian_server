import { requireAdminAuth } from '@/lib/admin/auth'
import { getCasingList } from '@/lib/admin/casing-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/casing/lists — 对齐 CasingController::lists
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

  const name = searchParams.get('name') ?? ''

  // PHP 默认 null；仅 0/1 过滤，其它/缺失不过滤
  const isPresaleRaw = searchParams.get('is_presale')
  let isPresale: number | null = null
  if (isPresaleRaw !== null && isPresaleRaw !== '') {
    if (!Number.isInteger(Number(isPresaleRaw))) return fail('参数有误')
    const n = Number(isPresaleRaw)
    if ([0, 1].includes(n)) isPresale = n
  }

  const startTime = searchParams.get('start_time')
  const endTime = searchParams.get('end_time')
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  const categoryRaw = searchParams.get('category_id')
  const categoryId = categoryRaw == null || categoryRaw === '' ? 0 : Number(categoryRaw)
  if (categoryRaw != null && categoryRaw !== '' && (!Number.isInteger(categoryId) || categoryId < 1)) {
    return fail('分类ID不能为空')
  }

  const goodsName = searchParams.get('goods_name') ?? ''
  const sortField = (searchParams.get('sort_field') || '').trim()
  const sortValue = (searchParams.get('sort_value') || '').trim()
  if (sortField && sortField !== 'price') return fail('排序规则格式有误')
  if (sortValue && !['asc', 'desc'].includes(sortValue)) return fail('排序值格式有误')

  const data = await getCasingList({
    page,
    limit,
    name,
    isPresale,
    startTime: startTime || null,
    endTime: endTime || null,
    categoryId: Number.isInteger(categoryId) ? categoryId : 0,
    goodsName,
    sortField,
    sortValue,
  })
  return ok(data)
}
