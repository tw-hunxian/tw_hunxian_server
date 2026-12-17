import { detectPlatformSource, getClientAdList } from '@/lib/client/ad'
import { readBearerToken, USER_LOGIN_TOKEN_PREFIX } from '@/lib/client/auth'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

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

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const type = Number(params.get('type') ?? 0)
  const page = Number(params.get('page') ?? 1)
  const pageSize = Number(params.get('page_size') ?? 20)

  if (!Number.isInteger(type)) return fail('廣告類型參數錯誤')
  if (!Number.isInteger(page) || page < 1) return fail('頁碼參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 5 || pageSize > 50) return fail('每頁條數參數錯誤')

  const uid = await getOptionalUid(request)
  const platform = detectPlatformSource(request)
  const data = await getClientAdList({ page, pageSize, type, uid, platform })
  return ok(data)
}
