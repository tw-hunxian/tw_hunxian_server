import { formatTs as formatTsBase } from '@/lib/admin/roll-shared'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

export const BOX_TYPE_BOUNDLESS = 1
export const BOX_TYPE_STAGES = 5

export const REWARD_TYPE_PERCENTAGE = 1 // 百分比
export const REWARD_TYPE_INTEGRAL = 2 // 平台币
export const REWARD_TYPE_GOODS = 3 // 商品
export const REWARD_TYPE_COUPON = 4 // 优惠券
export const REWARD_TYPE_GUARANTEE = 5 // 保底

export const REWARD_COIN_TYPE_INTEGRAL = 1 // 平台币
export const REWARD_COIN_TYPE_BOX_COIN = 3 // 盲盒币

export const IS_RELEASE_HIDE = 0
export const IS_RELEASE_SHOW = 1
export const STATUS_NORMAL = 0
export const STATUS_DELETE = 1

export class BoxActivityAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BoxActivityAdminError'
  }
}

export function formatTs(v: unknown): string {
  return formatTsBase(v)
}

export function num(v: unknown): number {
  return Number(v ?? 0)
}

// 对齐 getAdminGlobalLockKey('box_activity') + RedisTool::block($key, 1)
export async function acquireBoxActivityLock(): Promise<void> {
  const redis = getRedis()
  if (redis.status === 'wait') await redis.connect().catch(() => undefined)
  const lockKey = buildRedisKey('admin:submit:limit:box_activity')
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 1)
  else throw new BoxActivityAdminError('操作频繁，请稍后重试')
}
