import { requireAdminAuth } from '@/lib/admin/auth'
import { getGoodsSelect } from '@/lib/admin/goods-select'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/goods/getGoods — 对齐 GoodsController::getGoods（选品下拉）
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (!Number.isInteger(page)) return fail('分页格式有误')
  if (!Number.isInteger(limit)) return fail('分页长度格式有误')

  const playTypeRaw = searchParams.get('play_type')
  if (playTypeRaw != null && playTypeRaw !== '' && !Number.isInteger(Number(playTypeRaw))) {
    return fail('参数有误')
  }

  const goodsTypeRaw = searchParams.get('goods_type')
  if (goodsTypeRaw != null && goodsTypeRaw !== '' && !Number.isInteger(Number(goodsTypeRaw))) {
    return fail('参数有误')
  }

  const goodsIdRaw = searchParams.get('goods_id')
  if (goodsIdRaw != null && goodsIdRaw !== '' && !Number.isInteger(Number(goodsIdRaw))) {
    return fail('商品ID格式有误')
  }

  const sortField = (searchParams.get('sort_field') || '').trim()
  const sortValue = (searchParams.get('sort_value') || '').trim()
  if (
    sortField
    && !['price', 'cost_price', 'recovery_price', 'recovery_rate', 'pending_rate', 'shipping_rate'].includes(sortField)
  ) {
    return fail('排序规则格式有误')
  }
  if (sortValue && !['asc', 'desc'].includes(sortValue)) {
    return fail('排序值格式有误')
  }

  const minCostRaw = searchParams.get('min_cost_price')
  const maxCostRaw = searchParams.get('max_cost_price')
  if (minCostRaw != null && minCostRaw !== '' && Number.isNaN(Number(minCostRaw))) {
    return fail('参数有误')
  }
  if (maxCostRaw != null && maxCostRaw !== '' && Number.isNaN(Number(maxCostRaw))) {
    return fail('参数有误')
  }

  const includeRaw = searchParams.get('include_goods_box')
  const includeGoodsBox = includeRaw == null || includeRaw === '' ? 1 : Number(includeRaw)
  if (includeRaw != null && includeRaw !== '' && ![0, 1].includes(includeGoodsBox)) {
    return fail('参数有误')
  }

  const goodsName = (searchParams.get('goods_name') || '').trim()

  const data = await getGoodsSelect({
    page,
    limit,
    goodsName,
    goodsId: goodsIdRaw ?? '',
    goodsType: goodsTypeRaw ?? '',
    minCostPriceYuan: minCostRaw ?? 0,
    maxCostPriceYuan: maxCostRaw ?? 0,
    includeGoodsBox,
    sortField,
    sortValue,
  })
  return ok(data)
}
