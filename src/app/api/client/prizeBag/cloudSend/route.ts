import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { cloudSendPrizeBag, parseGoodsData, PrizeBagActionError } from '@/lib/client/prize-bag-actions'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/prizeBag/cloudSend
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { goods_data?: unknown, coin_type?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const coinType = Number(body.coin_type ?? 1)
  if (![1, 4].includes(coinType)) return fail('幣種參數錯誤')

  try {
    const goodsData = parseGoodsData(body.goods_data)
    await cloudSendPrizeBag(uid, goodsData, coinType)
    return ok(null)
  }
  catch (error) {
    if (error instanceof PrizeBagActionError) {
      console.error('[prizeBag/cloudSend]', error.message)
      return fail(error.message)
    }
    console.error('[prizeBag/cloudSend]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
