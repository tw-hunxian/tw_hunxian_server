import { requireAdminAuth } from '@/lib/admin/auth'
import { getAllLimitedStatistics } from '@/lib/admin/limited-statistics'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/limited/getAllLimitedStatistics — 对齐 LimitedController::getAllLimitedStatistics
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

  const data = await getAllLimitedStatistics({
    page,
    limit,
    name,
    isPresale,
    startTime: startTime || null,
    endTime: endTime || null,
    categoryId: Number.isInteger(categoryId) ? categoryId : 0,
    goodsName,
  })
  return ok(data)
}
