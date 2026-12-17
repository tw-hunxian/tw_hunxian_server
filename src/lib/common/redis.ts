import 'server-only'
import Redis from 'ioredis'

const DEFAULT_REDIS_URL = 'redis://127.0.0.1:6379' // 默认连本地 Redis
let client: Redis | null = null

export function buildRedisKey(key: string): string {
  const prefix = process.env.REDIS_PREFIX?.trim() || ''
  return prefix ? `${prefix}${key}` : key
}

export function getRedis(): Redis {
  if (!client) {
    const url = process.env.REDIS_URL?.trim() || DEFAULT_REDIS_URL
    client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 1500,
    })
    client.on('error', () => {
      // 本地 Redis 未启动时避免未捕获异常刷屏，调用方按降级逻辑处理
    })
  }
  return client
}
