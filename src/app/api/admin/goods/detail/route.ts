import { requireAdminAuth } from '@/lib/admin/auth'
import { getGoodsDetail, GoodsMutateError } from '@/lib/admin/goods-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/goods/detail?goods_id= — 对齐 GoodsController::detail
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const goodsId = Number(searchParams.get('goods_id'))
  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品ID不能为空')

  try {
    const data = await getGoodsDetail(goodsId)
    return ok(data)
  } catch (error) {
    if (error instanceof GoodsMutateError) return fail(error.message)
    console.error('[goods/detail]', error)
    return fail('操作失败')
  }
}
