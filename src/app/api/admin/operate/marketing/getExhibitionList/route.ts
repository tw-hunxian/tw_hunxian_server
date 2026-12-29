import { requireAdminAuth } from '@/lib/admin/auth'
import { getExhibitionList } from '@/lib/admin/exhibition'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getExhibitionList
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

  const name = searchParams.get('name')
  const goodsName = searchParams.get('goods_name')
  const startDate = searchParams.get('start_date')
  const endDate = searchParams.get('end_date')
  if (name != null && typeof name !== 'string') return fail('名称格式不正确')
  if (goodsName != null && typeof goodsName !== 'string') return fail('商品名称格式不正确')
  if (startDate != null && startDate !== '' && Number.isNaN(Date.parse(startDate))) return fail('开始日期格式有误')
  if (endDate != null && endDate !== '' && Number.isNaN(Date.parse(endDate))) return fail('结束日期格式有误')

  const data = await getExhibitionList({
    page,
    limit,
    name: name ?? '',
    goods_name: goodsName ?? '',
    start_date: startDate ?? '',
    end_date: endDate ?? '',
  })
  return ok(data)
}
