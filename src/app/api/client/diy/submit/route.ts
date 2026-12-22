import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { DiyError } from '@/lib/client/diy'
import { submitDiyBuy } from '@/lib/client/diy-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/diy/submit — 对齐 DiyController::submit（本批不含现金）
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: {
    wish_id?: number
    floors_id?: number
    wish_probability?: number
    compute_price?: number
    num?: number
    is_integral?: number
    action?: number
  }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const wishId = Number(body.wish_id ?? 0)
  const floorsId = Number(body.floors_id ?? 0)
  const wishProbability = Number(body.wish_probability ?? 0)
  const computePrice = Number(body.compute_price ?? 0)
  const num = Number(body.num ?? 0)
  const isIntegral = Number(body.is_integral ?? 1)
  const action = Number(body.action ?? 0)

  if (!Number.isInteger(wishId) || wishId < 1) return fail('心儀參數錯誤')
  if (!Number.isInteger(floorsId) || floorsId < 1) return fail('保底參數錯誤')
  if (!(wishProbability >= 0.01 && wishProbability <= 80)) return fail('概率參數錯誤')
  if (!(computePrice > 0)) return fail('金額參數錯誤')
  if (!Number.isInteger(num) || num < 1 || num > 30) return fail('數量參數錯誤')
  if (![1, 2].includes(isIntegral)) return fail('暫不支援該支付方式')
  if (![0, 1].includes(action)) return fail('參數錯誤')

  try {
    const data = await submitDiyBuy(uid, {
      wishId,
      floorsId,
      wishProbability,
      computePrice,
      num,
      action,
      isIntegral,
    })
    return ok(data)
  }
  catch (error) {
    if (error instanceof DiyError) return fail(error.message)
    console.error('[diy/submit]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
