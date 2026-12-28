import { requireAdminAuth } from '@/lib/admin/auth'
import { getAllBoundlessStatistics } from '@/lib/admin/boundless-statistics'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/boundless/getAllBoundlessStatistics — 对齐 BoundlessController::getAllBoundlessStatistics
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
  const isPresaleRaw = searchParams.get('is_presale')
  let isPresale: number | null = null
  if (isPresaleRaw !== null) {
    if (isPresaleRaw === '' || !Number.isInteger(Number(isPresaleRaw))) return fail('参数有误')
    isPresale = Number(isPresaleRaw)
  }

  const categoryRaw = searchParams.get('category_id')
  const categoryId = categoryRaw == null || categoryRaw === '' ? 0 : Number(categoryRaw)
  const goodsName = searchParams.get('goods_name') ?? ''
  const startTime = searchParams.get('start_time')
  const endTime = searchParams.get('end_time')
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  const minPriceRaw = searchParams.get('min_price')
  const maxPriceRaw = searchParams.get('max_price')
  const minPrice = minPriceRaw == null || minPriceRaw === '' ? -1 : Number(minPriceRaw)
  const maxPrice = maxPriceRaw == null || maxPriceRaw === '' ? -1 : Number(maxPriceRaw)
  if (minPriceRaw != null && minPriceRaw !== '' && !Number.isFinite(minPrice)) return fail('最低消费金额格式不正确')
  if (maxPriceRaw != null && maxPriceRaw !== '' && !Number.isFinite(maxPrice)) return fail('最高消费金额格式不正确')

  const data = await getAllBoundlessStatistics({
    page,
    limit,
    name,
    isPresale,
    startTime: startTime || null,
    endTime: endTime || null,
    categoryId: Number.isInteger(categoryId) ? categoryId : 0,
    goodsName,
    minPrice,
    maxPrice,
  })
  return ok(data)
}
