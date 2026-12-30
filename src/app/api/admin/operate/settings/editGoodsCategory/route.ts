import { requireAdminAuth } from '@/lib/admin/auth'
import { GoodsCategoryAdminError, editGoodsCategory } from '@/lib/admin/goods-category'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/editGoodsCategory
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
  if (typeof body.name !== 'string' || !body.name.trim()) return fail('名称不能为空')
  if (![0, 1].includes(Number(body.status))) return fail('状态格式不正确')
  if (!Number.isInteger(Number(body.weigh))) return fail('权重格式不正确')

  try {
    await editGoodsCategory({
      goods_category_id: goodsCategoryId,
      name: body.name,
      status: Number(body.status),
      weigh: Number(body.weigh),
    })
    return ok(null)
  } catch (e) {
    if (e instanceof GoodsCategoryAdminError) return fail(e.message)
    console.error('[editGoodsCategory]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
