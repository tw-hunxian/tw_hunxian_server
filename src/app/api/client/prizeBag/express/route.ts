import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { expressPrizeBag, parseGoodsData, PrizeBagActionError } from '@/lib/client/prize-bag-actions'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/prizeBag/express
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { goods_data?: unknown, address_id?: number, pay_channel?: string }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const addressId = Number(body.address_id ?? 0)
  if (!Number.isInteger(addressId) || addressId < 1) return fail('地址參數錯誤')

  try {
    const goodsData = parseGoodsData(body.goods_data)
    const data = await expressPrizeBag(uid, goodsData, addressId, String(body.pay_channel ?? ''))
    return ok(data)
  }
  catch (error) {
    if (error instanceof PrizeBagActionError) {
      console.error('[prizeBag/express]', error.message)
      return fail(error.message)
    }
    console.error('[prizeBag/express]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
