import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { expressPreviewPrizeBag, parseGoodsData, PrizeBagActionError } from '@/lib/client/prize-bag-actions'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/prizeBag/expressPreview
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { goods_data?: unknown }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  try {
    const goodsData = parseGoodsData(body.goods_data)
    const data = await expressPreviewPrizeBag(uid, goodsData)
    return ok(data)
  }
  catch (error) {
    if (error instanceof PrizeBagActionError) {
      console.error('[prizeBag/expressPreview]', error.message)
      return fail(error.message)
    }
    console.error('[prizeBag/expressPreview]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
