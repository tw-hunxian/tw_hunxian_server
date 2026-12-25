import { requireAdminAuth } from '@/lib/admin/auth'
import { getGoodsConversion } from '@/lib/admin/goods-conversion'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/goods/getGoodsConversion?goods_id=
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const goodsId = Number(searchParams.get('goods_id'))
  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品ID不能为空')

  try {
    const data = await getGoodsConversion(goodsId)
    return ok(data)
  } catch (error) {
    console.error('[goods/getGoodsConversion]', error)
    return fail('操作失败')
  }
}
