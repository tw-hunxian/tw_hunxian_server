import { requireAdminAuth } from '@/lib/admin/auth'
import { usageConditionGameplay } from '@/lib/admin/goods-usage'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

function parseUsageQuery(url: string) {
  const { searchParams } = new URL(url)
  const goodsId = Number(searchParams.get('goods_id'))
  const page = searchParams.get('page') != null ? Number(searchParams.get('page')) : 1
  const limit = searchParams.get('limit') != null ? Number(searchParams.get('limit')) : 20
  return { goodsId, page, limit }
}

// GET /api/admin/goods/usageConditionGameplay
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { goodsId, page, limit } = parseUsageQuery(request.url)
  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品ID不能为空')
  if (page != null && !Number.isInteger(page)) return fail('分页参数有误')
  if (limit != null && !Number.isInteger(limit)) return fail('分页参数有误')

  try {
    return ok(await usageConditionGameplay(page, limit, goodsId))
  } catch (error) {
    console.error('[goods/usageConditionGameplay]', error)
    return fail('操作失败')
  }
}
