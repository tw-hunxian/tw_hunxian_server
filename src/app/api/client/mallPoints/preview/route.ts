import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getUserVipLevel, MallPointsError, previewMallPoints } from '@/lib/client/mall-points'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/mallPoints/preview
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { points_mall_id?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const pointsMallId = Number(body.points_mall_id ?? 0)
  if (!Number.isInteger(pointsMallId) || pointsMallId < 1) return fail('商城商品參數錯誤')

  try {
    const userVipLevel = await getUserVipLevel(uid)
    const data = await previewMallPoints(uid, userVipLevel, pointsMallId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof MallPointsError) {
      console.error('[mallPoints/preview]', error.message)
      return fail(error.message)
    }
    console.error('[mallPoints/preview]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
