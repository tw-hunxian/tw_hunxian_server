import { requireAdminAuth } from '@/lib/admin/auth'
import { addBoxGoods, GoodsMutateError, type BoxPrizeInput } from '@/lib/admin/goods-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/goods/addBoxGoods — 对齐 GoodsController::addBoxGoods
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
  const prizeListRaw = body.prize_list

  if (!Number.isInteger(goodsCategoryId) || goodsCategoryId < 1) return fail('商品分类不能为空')
  if (!name.trim()) return fail('名称不能为空')
  if (!coverPic) return fail('封面图不能为空')
  if (!bigPic) return fail('详情大图不能为空')
  if (!Array.isArray(prizeListRaw) || prizeListRaw.length === 0) return fail('赏品列表格式有误')

  const prizeList: BoxPrizeInput[] = []
  for (const item of prizeListRaw) {
    if (!item || typeof item !== 'object') return fail('赏品列表格式有误')
    const row = item as Record<string, unknown>
    const goodsId = Number(row.goods_id)
    const level = Number(row.level)
    const probability = Number(row.probability)
    if (!Number.isInteger(goodsId) || goodsId < 1) return fail('赏品列表格式有误')
    if (!Number.isInteger(level)) return fail('赏品列表格式有误')
    if (!Number.isFinite(probability)) return fail('赏品列表格式有误')
    prizeList.push({ goods_id: goodsId, level, probability })
  }

  try {
    await addBoxGoods({
      goodsCategoryId,
      name,
      coverPic,
      bigPic,
      prizeList,
    })
    return ok(null)
  } catch (error) {
    if (error instanceof GoodsMutateError) return fail(error.message)
    console.error('[goods/addBoxGoods]', error)
    return fail('操作失败')
  }
}
