import { readBearerToken, USER_LOGIN_TOKEN_PREFIX } from '@/lib/client/auth'
import { getInitConfig } from '@/lib/client/config'
import { readClientIp } from '@/lib/client/request-body'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import { ok } from '@/lib/response'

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
  const uid = await getOptionalUid(request)
  const ip = readClientIp(request)
  const data = await getInitConfig(uid, ip)
  return ok(data)
}
