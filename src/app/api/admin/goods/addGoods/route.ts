import { requireAdminAuth } from '@/lib/admin/auth'
import { addOrdinaryGoods, GoodsMutateError } from '@/lib/admin/goods-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/goods/addGoods — 对齐 GoodsController::addGoods（仅 goods_type=0）
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const goodsCategoryId = Number(body.goods_category_id)
  const name = body.name != null ? String(body.name) : ''
  const coverPic = body.cover_pic != null ? String(body.cover_pic) : ''
  const bigPic = body.big_pic != null ? String(body.big_pic) : ''
  const detail = body.detail != null ? String(body.detail) : ''
  const priceYuan = Number(body.price)
  const costPriceYuan = Number(body.cost_price)
  const recoveryPriceYuan = Number(body.recovery_price)
  const goodsType = Number(body.goods_type)
  const isPresale = body.is_presale != null && body.is_presale !== '' ? Number(body.is_presale) : 0
  const brand = body.brand != null ? String(body.brand) : ''
  const size = body.size != null ? String(body.size) : ''
  const material = body.material != null ? String(body.material) : ''

  if (!Number.isInteger(goodsCategoryId) || goodsCategoryId < 1) return fail('商品分类不能为空')
  if (!name.trim()) return fail('名称不能为空')
  if (!coverPic) return fail('封面图不能为空')
  if (!bigPic) return fail('详情大图不能为空')
  if (!Number.isInteger(priceYuan)) return fail('价格不能为空')
  if (!Number.isInteger(costPriceYuan)) return fail('成本价不能为空')
  if (!Number.isInteger(recoveryPriceYuan)) return fail('回收价不能为空')
  if (goodsType !== 0) return fail('商品类型有误')
  if (body.is_presale != null && body.is_presale !== '' && !Number.isInteger(isPresale)) {
    return fail('参数有误')
  }

  try {
    await addOrdinaryGoods({
      goodsCategoryId,
      name,
      coverPic,
      bigPic,
      detail,
      priceYuan,
      costPriceYuan,
      recoveryPriceYuan,
      goodsType,
      isPresale,
      brand,
      size,
      material,
    })
    return ok(null)
  } catch (error) {
    if (error instanceof GoodsMutateError) return fail(error.message)
    console.error('[goods/addGoods]', error)
    return fail('操作失败')
  }
}
