import { eq, and, inArray } from 'drizzle-orm'
import bcrypt from 'bcryptjs'
import { db } from '@/db'
import { mhAdmin, mhAuthGroup, mhConfig, mhIpWhitelist } from '@/db/schema'
import { getRedis, buildRedisKey } from '@/lib/common/redis'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { getMonopolyGridNum, getPlatformKey, getWhiteAdminPhone } from '@/lib/env'
import { verifyAdminCaptcha } from '@/lib/admin/captcha'
import { generateAdminToken } from '@/lib/admin/token'
import {
  ADMIN_LOGIN_ERROR_COUNT,
  ADMIN_LOGIN_IP,
  ADMIN_LOGIN_TOKEN_PREFIX,
  ADMIN_TOKEN_TTL,
} from '@/lib/admin/redis-keys'

const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const STATUS_CLOSE = 1 // is_lock 冻结

export type AdminSessionInfo = {
  admin_id: number
  username: string
  nickname: string
  phone: string
  group_id: number
  name: string
  is_customer: number
  monopoly_grid_num: number
  token: string
  login_ip?: string
}

export type LoginResult =
  | { ok: true, data: {
      token: string
      user_info: Omit<AdminSessionInfo, 'token'>
      sys_init: unknown[]
      menu: unknown[]
      client_host: string
      client_key: string
    } }
  | { ok: false, msg: string }

async function ensureRedis() {
  const redis = getRedis()
  if (redis.status === 'wait') {
    await redis.connect().catch(() => undefined)
  }
  return redis
}

export async function loginByAccount(input: {
  username: string
  password: string
  platform: string
  captcha: string
  key: string
  clientIp: string
}): Promise<LoginResult> {
  const { username, password, platform, captcha, key, clientIp } = input
  if (!username || !password || !platform || !captcha || !key) {
    return { ok: false, msg: '参数不完整' }
  }

  const redis = await ensureRedis()
  const errorKey = buildRedisKey(`${ADMIN_LOGIN_ERROR_COUNT}${username}`)
  const errorCount = Number((await redis.get(errorKey)) || 0)
  if (errorCount >= 5) {
    return { ok: false, msg: '账号或密码错误次数过多，请稍后再试' }
  }

  const captchaOk = await verifyAdminCaptcha(captcha, key)
  if (!captchaOk) {
    return { ok: false, msg: '验证码错误' }
  }

  if (platform !== getPlatformKey()) {
    return { ok: false, msg: '口令错误' }
  }

  const rows = await db
    .select({
      adminId: mhAdmin.adminId,
      username: mhAdmin.username,
      nickname: mhAdmin.nickname,
      phone: mhAdmin.phone,
      isLock: mhAdmin.isLock,
      status: mhAdmin.status,
      loginIp: mhAdmin.loginIp,
      password: mhAdmin.password,
      token: mhAdmin.token,
      groupId: mhAdmin.groupId,
      rules: mhAuthGroup.rules,
      name: mhAuthGroup.name,
    })
    .from(mhAdmin)
    .leftJoin(mhAuthGroup, eq(mhAuthGroup.groupId, mhAdmin.groupId))
    .where(eq(mhAdmin.username, username))
    .limit(1)

  const adminInfo = rows[0]
  if (!adminInfo || !bcrypt.compareSync(password, adminInfo.password)) {
    await redis.incr(errorKey)
    await redis.expire(errorKey, 900) // 对齐 RedisTool::incr 第二个参数为 TTL
    const next = Number((await redis.get(errorKey)) || 0)
    if (next >= 5) {
      await redis.expire(errorKey, 3600)
    }
    return { ok: false, msg: '账号或密码错误' }
  }

  if (!adminInfo.rules) {
    return { ok: false, msg: '账号未分配权限组' }
  }
  if (adminInfo.isLock === STATUS_CLOSE) {
    return { ok: false, msg: '账号已禁用' }
  }
  if (adminInfo.status === STATUS_DELETE) {
    return { ok: false, msg: '账号已删除' }
  }

  // 非超管校验 IP
  const superGroupRows = await db
    .select({ groupId: mhAuthGroup.groupId })
    .from(mhAuthGroup)
    .where(and(eq(mhAuthGroup.rules, '*'), eq(mhAuthGroup.status, STATUS_NORMAL)))
    .limit(1)
  const adminGroupId = superGroupRows[0]?.groupId ?? 1
  const whitePhone = getWhiteAdminPhone()
  if (adminInfo.groupId !== adminGroupId && adminInfo.phone !== whitePhone) {
    const whitelistExists = await db
      .select({ id: mhIpWhitelist.ipWhitelistId })
      .from(mhIpWhitelist)
      .where(eq(mhIpWhitelist.status, STATUS_NORMAL))
      .limit(1)
    const hasWhitelist = whitelistExists.length > 0
    const boundIp = adminInfo.loginIp || ''

    if (!hasWhitelist && !boundIp) {
      return { ok: false, msg: '系统异常，请联系管理员（500000）' }
    }

    if (boundIp && boundIp !== '0.0.0.0') {
      if (boundIp !== clientIp) {
        return { ok: false, msg: '系统异常，请联系管理员（500001）' }
      }
    } else if (!boundIp) {
      const okIp = await db
        .select({ id: mhIpWhitelist.ipWhitelistId })
        .from(mhIpWhitelist)
        .where(and(
          eq(mhIpWhitelist.status, STATUS_NORMAL),
          inArray(mhIpWhitelist.ip, [clientIp, '0.0.0.0']),
        ))
        .limit(1)
      if (!okIp.length) {
        return { ok: false, msg: '系统异常，请联系管理员（500002）' }
      }
    }
  }

  const token = generateAdminToken(adminInfo.adminId)
  const now = getHongKongNow()
  const updated = await db
    .update(mhAdmin)
    .set({ token, updateTime: now })
    .where(eq(mhAdmin.adminId, adminInfo.adminId))
    .returning({ adminId: mhAdmin.adminId })

  if (!updated.length) {
    return { ok: false, msg: '系统异常，请联系管理员（500003）' }
  }

  let isCustomer = 0
  if (adminInfo.name && adminInfo.name.includes('客服')) {
    isCustomer = 1
  }

  if (adminInfo.token) {
    await redis.del(buildRedisKey(`${ADMIN_LOGIN_TOKEN_PREFIX}${adminInfo.token}`))
  }

  const session: AdminSessionInfo = {
    admin_id: adminInfo.adminId,
    username: adminInfo.username,
    nickname: adminInfo.nickname,
    phone: adminInfo.phone,
    group_id: adminInfo.groupId,
    name: adminInfo.name || '',
    is_customer: isCustomer,
    monopoly_grid_num: getMonopolyGridNum(),
    token,
    login_ip: adminInfo.loginIp,
  }

  await redis.set(
    buildRedisKey(`${ADMIN_LOGIN_TOKEN_PREFIX}${token}`),
    JSON.stringify({ admin_info: session }),
    'EX',
    ADMIN_TOKEN_TTL,
  )
  await redis.del(errorKey)
  await redis.hset(
    buildRedisKey(ADMIN_LOGIN_IP),
    String(adminInfo.adminId),
    JSON.stringify({
      nickname: adminInfo.nickname,
      last_login_ip: clientIp,
      ip_attribution: '',
      level: -1,
      monopoly_grid_num: getMonopolyGridNum(),
    }),
  )

  // 对齐 ConfigModel::getGroupLists('基础配置')；前端用 name/value（如 source_domain_name）
  const sysInit = await db
    .select({
      config_id: mhConfig.configId,
      name: mhConfig.name,
      group: mhConfig.group,
      title: mhConfig.title,
      tip: mhConfig.tip,
      type: mhConfig.type,
      value: mhConfig.value,
      content: mhConfig.content,
      extend: mhConfig.extend,
    })
    .from(mhConfig)
    .where(eq(mhConfig.group, '基础配置'))

  const { token: _t, login_ip: _ip, ...userInfo } = session
  return {
    ok: true,
    data: {
      token,
      user_info: userInfo,
      sys_init: sysInit,
      menu: [],
      client_host: process.env.GOEASY_CLIENT_HOST?.trim() || 'hangzhou.goeasy.io',
      client_key: process.env.GOEASY_CLIENT_KEY?.trim() || '',
    },
  }
}

export async function requireAdminAuth(req: Request): Promise<
  | { ok: true, admin: AdminSessionInfo }
  | { ok: false, response: Response }
> {
  const auth = req.headers.get('authorization') || ''
  const m = auth.match(/^Bearer\s+(.+)$/i)
  const token = m?.[1]?.trim() || ''
  if (!token) {
    return {
      ok: false,
      response: Response.json({ code: 401, msg: '未登录', data: null }, { status: 401 }),
    }
  }

  const redis = await ensureRedis()
  const cacheKey = buildRedisKey(`${ADMIN_LOGIN_TOKEN_PREFIX}${token}`)
  const raw = await redis.get(cacheKey)
  if (!raw) {
    return {
      ok: false,
      response: Response.json({ code: 401, msg: '登录已过期', data: null }, { status: 401 }),
    }
  }

  let parsed: { admin_info?: AdminSessionInfo }
  try {
    parsed = JSON.parse(raw) as { admin_info?: AdminSessionInfo }
  } catch {
    return {
      ok: false,
      response: Response.json({ code: 401, msg: '登录态无效', data: null }, { status: 401 }),
    }
  }

  const admin = parsed.admin_info
  if (!admin?.admin_id) {
    return {
      ok: false,
      response: Response.json({ code: 401, msg: '登录态无效', data: null }, { status: 401 }),
    }
  }

  // 滑动续期，对齐旧中间件
  await redis.expire(cacheKey, ADMIN_TOKEN_TTL)
  return { ok: true, admin }
}
