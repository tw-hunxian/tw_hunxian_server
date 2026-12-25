import { requireAdminAuth } from '@/lib/admin/auth'
import { giftGoods } from '@/lib/admin/goods-gift'
import { GoodsMutateError } from '@/lib/admin/goods-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/goods/giftGoods — 对齐 GoodsController::giftGoods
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
  const uid = Number(body.uid)
  const giftNum = Number(body.gift_num)
  const remark = body.remark != null ? String(body.remark) : ''

  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品ID不能为空')
  if (!Number.isInteger(uid) || uid < 1) return fail('用户ID不能为空')
  if (!Number.isInteger(giftNum) || giftNum < 1 || giftNum > 10) return fail('赠送数量有误')

  try {
    await giftGoods({
      goodsId,
      uid,
      giftNum,
      remark,
      adminId: auth.admin.admin_id,
    })
    return ok(null)
  } catch (error) {
    if (error instanceof GoodsMutateError) return fail(error.message)
    console.error('[goods/giftGoods]', error)
    return fail('操作失败')
  }
}
