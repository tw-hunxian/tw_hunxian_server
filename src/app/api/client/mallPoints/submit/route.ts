import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getUserVipLevel, MallPointsError, submitMallPoints } from '@/lib/client/mall-points'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/mallPoints/submit
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { points_mall_id?: number, num?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const pointsMallId = Number(body.points_mall_id ?? 0)
  const num = Number(body.num ?? 0)
  if (!Number.isInteger(pointsMallId) || pointsMallId < 1) return fail('商城商品參數錯誤')
  if (!Number.isInteger(num) || num < 1) return fail('數量參數錯誤')

  try {
    const userVipLevel = await getUserVipLevel(uid)
    const data = await submitMallPoints(uid, userVipLevel, pointsMallId, num)
    return ok(data)
  }
  catch (error) {
    if (error instanceof MallPointsError) {
      console.error('[mallPoints/submit]', error.message)
      return fail(error.message, error.code === 402 ? 402 : 1)
    }
    console.error('[mallPoints/submit]', error)
    return fail('建立訂單失敗')
  }
}
