import { requireAdminAuth } from '@/lib/admin/auth'
import { usageConditionWishExhibition } from '@/lib/admin/goods-usage'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/goods/usageConditionWishExhibition
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const goodsId = Number(searchParams.get('goods_id'))
  const page = searchParams.get('page') != null ? Number(searchParams.get('page')) : 1
  const limit = searchParams.get('limit') != null ? Number(searchParams.get('limit')) : 20
  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品ID不能为空')
  if (!Number.isInteger(page) || !Number.isInteger(limit)) return fail('分页参数有误')

  try {
    return ok(await usageConditionWishExhibition(page, limit, goodsId))
  } catch (error) {
    console.error('[goods/usageConditionWishExhibition]', error)
    return fail('操作失败')
  }
}
