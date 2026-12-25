import { requireAdminAuth } from '@/lib/admin/auth'
import { getLimitedList } from '@/lib/admin/limited-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/limited/lists — 对齐 LimitedController::lists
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
  if (searchParams.has('name') && typeof name !== 'string') return fail('名称格式不正确')

  const isPresaleRaw = searchParams.get('is_presale')
  let isPresale: number | null = null
  if (isPresaleRaw !== null) {
    if (isPresaleRaw === '' || !Number.isInteger(Number(isPresaleRaw)) || ![0, 1].includes(Number(isPresaleRaw))) {
      return fail('参数有误')
    }
    isPresale = Number(isPresaleRaw)
  }

  const startTime = searchParams.get('start_time')
  const endTime = searchParams.get('end_time')
  // 对齐 date 校验：有值时需可解析
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  const categoryRaw = searchParams.get('category_id')
  const categoryId = categoryRaw == null || categoryRaw === '' ? 0 : Number(categoryRaw)
  if (categoryRaw != null && categoryRaw !== '' && (!Number.isInteger(categoryId) || categoryId < 1)) {
    return fail('category_id 不能为空')
  }

  const goodsName = searchParams.get('goods_name') ?? ''
  const sortField = (searchParams.get('sort_field') || '').trim()
  const sortValue = (searchParams.get('sort_value') || '').trim()
  if (sortField && sortField !== 'price') return fail('排序规则格式有误')
  if (sortValue && !['asc', 'desc'].includes(sortValue)) return fail('排序值格式有误')

  const data = await getLimitedList({
    page,
    limit,
    name,
    isPresale,
    startTime: startTime || null,
    endTime: endTime || null,
    categoryId,
    goodsName,
    sortField,
    sortValue,
  })
  return ok(data)
}
