import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getGoodsList } from '@/lib/admin/goods-list'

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

  const minCostRaw = searchParams.get('min_cost_price')
  const maxCostRaw = searchParams.get('max_cost_price')
  if (minCostRaw != null && minCostRaw !== '' && Number.isNaN(Number(minCostRaw))) {
    return fail('参数有误')
  }
  if (maxCostRaw != null && maxCostRaw !== '' && Number.isNaN(Number(maxCostRaw))) {
    return fail('参数有误')
  }

  const isPresaleRaw = searchParams.get('is_presale')
  let isPresale: number | null = null
  // 对齐旧 isset($isPresale)：未传则 null 不筛；传了则整数校验
  if (isPresaleRaw !== null) {
    if (isPresaleRaw === '' || !Number.isInteger(Number(isPresaleRaw))) return fail('参数有误')
    isPresale = Number(isPresaleRaw)
  }

  const categoryRaw = searchParams.get('goods_category_id')
  if (categoryRaw != null && categoryRaw !== '' && !Number.isInteger(Number(categoryRaw))) {
    return fail('参数有误')
  }

  const sortField = (searchParams.get('sort_field') || '').trim()
  const sortValue = (searchParams.get('sort_value') || '').trim()
  if (sortField && !['price', 'cost_price', 'recovery_price'].includes(sortField)) {
    return fail('排序规则格式有误')
  }
  if (sortValue && !['asc', 'desc'].includes(sortValue)) {
    return fail('排序值格式有误')
  }

  const isDeleteRaw = searchParams.get('is_delete')
  const isDelete = isDeleteRaw == null || isDeleteRaw === '' ? 0 : Number(isDeleteRaw)
  if (!Number.isInteger(isDelete)) return fail('参数有误')

  const goodsTypeRaw = searchParams.get('goods_type')
  const goodsType = goodsTypeRaw == null || goodsTypeRaw === '' ? -1 : Number(goodsTypeRaw)
  if (goodsTypeRaw != null && goodsTypeRaw !== '') {
    if (!Number.isInteger(goodsType) || ![0, 4].includes(goodsType)) return fail('参数有误')
  }

  const name = (searchParams.get('name') || '').trim()

  const data = await getGoodsList({
    page,
    limit,
    name,
    goodsCategoryId: categoryRaw ?? '',
    minCostPriceYuan: minCostRaw ?? 0,
    maxCostPriceYuan: maxCostRaw ?? 0,
    isPresale,
    sortField,
    sortValue,
    isDelete,
    goodsType,
  })
  return ok(data)
}
