import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getMallPointsList, getUserVipLevel, MallPointsError } from '@/lib/client/mall-points'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/mallPoints/lists
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const { searchParams } = new URL(request.url)
  const page = Number(searchParams.get('page') ?? 1)
  const pageSize = Number(searchParams.get('page_size') ?? 20)
  const vipLevelRaw = searchParams.get('vip_level')
  const vipLevel = vipLevelRaw === null || vipLevelRaw === '' ? -1 : Number(vipLevelRaw)
  const type = Number(searchParams.get('type') ?? 0)

  if (!Number.isInteger(page) || page < 1) return fail('頁碼錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 50) return fail('每頁數量錯誤')
  if (!Number.isInteger(vipLevel)) return fail('VIP等級錯誤')
  if (!Number.isInteger(type) || type < 0) return fail('類型錯誤')

  try {
    const userVipLevel = await getUserVipLevel(uid)
    const data = await getMallPointsList({
      uid,
      userVipLevel,
      page,
      pageSize,
      vipLevel,
      type,
    })
    return ok(data)
  }
  catch (error) {
    if (error instanceof MallPointsError) {
      console.error('[mallPoints/lists]', error.message)
      return fail(error.message)
    }
    console.error('[mallPoints/lists]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
