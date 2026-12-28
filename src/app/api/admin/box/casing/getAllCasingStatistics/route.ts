import { requireAdminAuth } from '@/lib/admin/auth'
import { getAllCasingStatistics } from '@/lib/admin/casing-statistics'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/casing/getAllCasingStatistics — 对齐 CasingController::getAllCasingStatistics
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
  if (isPresaleRaw !== null && isPresaleRaw !== '') {
    if (!Number.isInteger(Number(isPresaleRaw))) return fail('参数有误')
    const n = Number(isPresaleRaw)
    if ([0, 1].includes(n)) isPresale = n
  }

  const categoryRaw = searchParams.get('category_id')
  const categoryId = categoryRaw == null || categoryRaw === '' ? 0 : Number(categoryRaw)
  const goodsName = searchParams.get('goods_name') ?? ''
  const startTime = searchParams.get('start_time')
  const endTime = searchParams.get('end_time')
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  const data = await getAllCasingStatistics({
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
