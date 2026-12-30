import { requireAdminAuth } from '@/lib/admin/auth'
import { GoodsCategoryAdminError, delGoodsCategory } from '@/lib/admin/goods-category'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/delGoodsCategory
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const goodsCategoryId = Number(body.goods_category_id)
  if (!Number.isInteger(goodsCategoryId) || goodsCategoryId < 1) return fail('商品分类ID不能为空')

  try {
    await delGoodsCategory(goodsCategoryId)
    return ok(null)
  } catch (e) {
    if (e instanceof GoodsCategoryAdminError) return fail(e.message)
    console.error('[delGoodsCategory]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
