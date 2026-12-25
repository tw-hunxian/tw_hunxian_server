import { requireAdminAuth } from '@/lib/admin/auth'
import { deleteGoods, GoodsMutateError } from '@/lib/admin/goods-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/goods/delGoods — 对齐 GoodsController::deleteGoods
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const goodsId = Number(body.goods_id)
  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品ID不能为空')

  try {
    await deleteGoods(goodsId)
    return ok(null)
  } catch (error) {
    if (error instanceof GoodsMutateError) return fail(error.message)
    console.error('[goods/delGoods]', error)
    return fail('操作失败')
  }
}
