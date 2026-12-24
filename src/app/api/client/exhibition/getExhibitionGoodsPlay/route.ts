import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { ExhibitionError, getExhibitionGoodsPlay } from '@/lib/client/exhibition'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/exhibition/getExhibitionGoodsPlay
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const goodsId = Number(new URL(request.url).searchParams.get('goods_id'))
  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品參數錯誤')

  try {
    return ok(await getExhibitionGoodsPlay(uid, goodsId))
  }
  catch (error) {
    if (error instanceof ExhibitionError) return fail(error.message)
    console.error('[exhibition/getExhibitionGoodsPlay]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
