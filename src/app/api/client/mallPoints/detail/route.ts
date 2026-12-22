import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getMallPointsDetail, getUserVipLevel, MallPointsError } from '@/lib/client/mall-points'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/mallPoints/detail
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const pointsMallId = Number(new URL(request.url).searchParams.get('points_mall_id') ?? 0)
  if (!Number.isInteger(pointsMallId) || pointsMallId < 1) return fail('商城商品參數錯誤')

  try {
    const userVipLevel = await getUserVipLevel(uid)
    const data = await getMallPointsDetail(uid, userVipLevel, pointsMallId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof MallPointsError) {
      console.error('[mallPoints/detail]', error.message)
      return fail(error.message)
    }
    console.error('[mallPoints/detail]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
