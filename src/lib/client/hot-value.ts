import 'server-only'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

// 1:1 迁移自 tw_backend/app/Library/BoxHotValue.php::getMap
export async function getHotValueMap(play: string, ids: number[]): Promise<Record<number, number>> {
  const uniqueIds = Array.from(new Set(ids))
  if (uniqueIds.length === 0) return {}

  try {
    const redis = getRedis()
    const keys = uniqueIds.map(id => buildRedisKey(`${play}:hot_value:${id}`))
    const values = await redis.mget(...keys)
    const map: Record<number, number> = {}
    uniqueIds.forEach((id, i) => {
      const val = values[i]
      if (val !== null && val !== undefined) {
        map[id] = Number.parseInt(val, 10) || 0
      }
    })
    return map
  }
  catch {
    // 本地 Redis 未连接时回退到数据库 hotValue 基值
    return {}
  }
}
