import { getGoodsBoxLevelPrizeList, PrizeBagUnboxError } from '@/lib/client/prize-bag-unbox'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/goods/goodsBoxDetail — 盲盒商品等级奖池预览（免登录）
export async function GET(request: Request) {
  const goodsId = Number(new URL(request.url).searchParams.get('goods_id') ?? 0)
  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品參數錯誤')

  try {
    const data = await getGoodsBoxLevelPrizeList(goodsId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof PrizeBagUnboxError) return fail(error.message)
    console.error('[goods/goodsBoxDetail]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
