import { requireAdminAuth } from '@/lib/admin/auth'
import {
  editBoxGoods,
  editOrdinaryGoods,
  GoodsMutateError,
  type BoxPrizeInput,
} from '@/lib/admin/goods-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

const GOODS_TYPE_BASE = 0
const GOODS_TYPE_BOX = 4

// POST /api/admin/goods/editGoods — 对齐 updateGoods（type 0 / 4）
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
  const goodsCategoryId = Number(body.goods_category_id)
  const name = body.name != null ? String(body.name) : ''
  const coverPic = body.cover_pic != null ? String(body.cover_pic) : ''
  const bigPic = body.big_pic != null ? String(body.big_pic) : ''
  const goodsType = Number(body.goods_type)

  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品ID不能为空')
  if (!Number.isInteger(goodsCategoryId) || goodsCategoryId < 1) return fail('商品分类不能为空')
  if (!name.trim()) return fail('名称不能为空')
  if (!coverPic) return fail('封面图不能为空')
  if (!bigPic) return fail('详情大图不能为空')

  try {
    if (goodsType === GOODS_TYPE_BOX) {
      const prizeListRaw = body.prize_list
      if (!Array.isArray(prizeListRaw) || prizeListRaw.length === 0) return fail('赏品列表格式有误')
      const prizeList: BoxPrizeInput[] = []
      for (const item of prizeListRaw) {
        if (!item || typeof item !== 'object') return fail('赏品列表格式有误')
        const row = item as Record<string, unknown>
        const prizeGoodsId = Number(row.goods_id)
        const level = Number(row.level)
        const probability = Number(row.probability)
        if (!Number.isInteger(prizeGoodsId) || prizeGoodsId < 1) return fail('赏品列表格式有误')
        if (!Number.isInteger(level)) return fail('赏品列表格式有误')
        if (!Number.isFinite(probability)) return fail('赏品列表格式有误')
        prizeList.push({ goods_id: prizeGoodsId, level, probability })
      }
      await editBoxGoods({ goodsId, goodsCategoryId, name, coverPic, bigPic, prizeList })
      return ok(null)
    }

    if (goodsType !== GOODS_TYPE_BASE) return fail('商品类型有误')

    const detail = body.detail != null ? String(body.detail) : ''
    const priceYuan = Number(body.price)
    const costPriceYuan = Number(body.cost_price)
    const recoveryPriceYuan = Number(body.recovery_price)
    const isPresale = body.is_presale != null && body.is_presale !== '' ? Number(body.is_presale) : undefined
    const status = body.status != null && body.status !== '' ? Number(body.status) : undefined
    const brand = body.brand != null ? String(body.brand) : ''
    const size = body.size != null ? String(body.size) : ''
    const material = body.material != null ? String(body.material) : ''

    if (!Number.isInteger(priceYuan)) return fail('价格不能为空')
    if (!Number.isInteger(costPriceYuan)) return fail('成本价不能为空')
    if (!Number.isInteger(recoveryPriceYuan)) return fail('回收价不能为空')
    if (isPresale != null && !Number.isInteger(isPresale)) return fail('参数有误')
    if (status != null && !(status === 0 || status === 1)) return fail('参数有误')

    await editOrdinaryGoods({
      goodsId,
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
      status,
      brand,
      size,
      material,
    })
    return ok(null)
  } catch (error) {
    if (error instanceof GoodsMutateError) return fail(error.message)
    console.error('[goods/editGoods]', error)
    return fail('操作失败')
  }
}
