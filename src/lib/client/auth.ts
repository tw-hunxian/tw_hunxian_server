import 'server-only'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

// 与旧库 functions.php 常量一致：token -> uid 映射，7 天过期
export const USER_LOGIN_TOKEN_PREFIX = 'user:login:'
export const USER_LOGIN_TIMEOUT = 86400 * 7
// 最后活跃时间，旧库鉴权时刷新，7 天无操作过期
export const USER_LAST_ACTIVE_PREFIX = 'user:last:active:'
// mh_user.status 为 smallint：0 表示正常（对应旧库 UserModel::STATUS_NORMAL = 0），1 表示禁用
export const USER_STATUS_NORMAL = 0

// 鉴权失败错误码沿用旧库 AuthController 的 400001~400006，便于前端与旧日志对照
export class ClientAuthError extends Error {
  constructor(public readonly code: number) {
    super(`未登入[${code}]`)
  }
}

// 旧库 loginToken：生成随机 token，写入 Redis 映射到 uid
// 旧库使用 generateUUID($uid)，新库使用随机 UUID，token 对外均为不透明字符串
export async function createLoginToken(uid: number): Promise<string> {
  const token = randomUUID()
  await getRedis().set(buildRedisKey(USER_LOGIN_TOKEN_PREFIX + token), String(uid), 'EX', USER_LOGIN_TIMEOUT)
  return token
}

// 从 Authorization: Bearer xxx 取 token，与 Laravel bearerToken() 行为一致
export function readBearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? ''
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : ''
}

// 校验登录态并返回 uid；每次校验都会刷新 token 过期时间与最后活跃时间（与旧库 authVerifyMethod 一致）
export async function requireLoginUid(request: Request): Promise<number> {
  // 未带 Authorization 头
  if (!request.headers.get('authorization')) throw new ClientAuthError(400001)

  const token = readBearerToken(request)
  if (!token) throw new ClientAuthError(400002)

  const redis = getRedis()
  const tokenKey = buildRedisKey(USER_LOGIN_TOKEN_PREFIX + token)
  const rawUid = await redis.get(tokenKey)
  const uid = Number(rawUid ?? 0)
  if (!uid) throw new ClientAuthError(400003)

  const [user] = await db
    .select({ uid: mhUser.uid, status: mhUser.status })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user) throw new ClientAuthError(400004)
  // 旧库还会判断「拉黑且有注销记录」返回 400005，注销记录表尚未迁移，此处只保留通用状态判断
  if (user.status !== USER_STATUS_NORMAL) throw new ClientAuthError(400006)

  await redis.expire(tokenKey, USER_LOGIN_TIMEOUT)
  await redis.set(buildRedisKey(USER_LAST_ACTIVE_PREFIX + uid), new Date().toISOString(), 'EX', USER_LOGIN_TIMEOUT)
  return uid
}

// 登出：删除 token 映射；token 为空时不做任何操作（与旧库 loginOut 一致）
export async function revokeLoginToken(token: string): Promise<void> {
  if (!token) return
  await getRedis().del(buildRedisKey(USER_LOGIN_TOKEN_PREFIX + token))
}
