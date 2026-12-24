import { readBearerToken, USER_LOGIN_TOKEN_PREFIX } from '@/lib/client/auth'
import { getOptionalVipLevel, getRecommendList } from '@/lib/client/recommend-list'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

const ALLOWED_CHANNELS = [1, 2, 4, 8, 16, 32, 63]

async function getOptionalUid(request: Request): Promise<number> {
  const token = readBearerToken(request)
  if (!token) return 0
  try {
    const raw = await getRedis().get(buildRedisKey(USER_LOGIN_TOKEN_PREFIX + token))
    return Number(raw ?? 0) || 0
  }
  catch {
    return 0
  }
}

// GET /api/client/global/recommendList — 对齐 GlobalController::recommendList
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const page = Number(params.get('page') ?? 1)
  const pageSize = Number(params.get('page_size') ?? 50)
  const channel = Number(params.get('channel') ?? 31)

  if (!Number.isInteger(page) || page < 1) return fail('頁碼參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 5 || pageSize > 50) return fail('每頁條數參數錯誤')
  if (!ALLOWED_CHANNELS.includes(channel)) return fail('渠道參數錯誤')

  try {
    const uid = await getOptionalUid(request)
    const vipLevel = await getOptionalVipLevel(uid)
    const data = await getRecommendList({ channel, vipLevel, page, pageSize })
    return ok(data)
  }
  catch (error) {
    console.error('[global/recommendList]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
