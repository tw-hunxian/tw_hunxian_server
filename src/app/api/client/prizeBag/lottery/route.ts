import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { lotteryGoodsBox, PrizeBagUnboxError } from '@/lib/client/prize-bag-unbox'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/prizeBag/lottery — 盲盒商品抽赏
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { goods_id?: number, num?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const goodsId = Number(body.goods_id ?? 0)
  const num = Number(body.num ?? 0)

  try {
    const data = await lotteryGoodsBox(uid, goodsId, num)
    return ok(data)
  }
  catch (error) {
    if (error instanceof PrizeBagUnboxError) {
      console.error('[prizeBag/lottery]', error.message)
      return fail(error.message)
    }
    console.error('[prizeBag/lottery]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
