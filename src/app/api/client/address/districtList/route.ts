import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { DISTRICT_TREE } from '@/lib/client/district-data'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

const CACHE_KEY = 'district:list'
const CACHE_TTL_SEC = 86400 * 7

// GET /api/client/address/districtList — 对齐 AddressController::districtList
export async function GET(request: Request) {
  try {
    await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  try {
    const redis = getRedis()
    const redisKey = buildRedisKey(CACHE_KEY)
    try {
      const cached = await redis.get(redisKey)
      if (cached) {
        return ok(JSON.parse(cached) as typeof DISTRICT_TREE)
      }
    }
    catch {
      // Redis 不可用时降级直接返回静态树
    }

    const data = DISTRICT_TREE
    try {
      await redis.set(redisKey, JSON.stringify(data), 'EX', CACHE_TTL_SEC)
    }
    catch {
      // 缓存失败不影响返回
    }
    return ok(data)
  }
  catch (error) {
    console.error('[address/districtList]', error)
    return ok(DISTRICT_TREE) // 最终兜底
  }
}
