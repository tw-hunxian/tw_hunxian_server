import 'server-only'
import { randomInt } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

// Redis 键名与旧库 functions.php 一致
export const EMAIL_LIMIT_PREFIX = 'email:limit:'
export const EMAIL_VERIFICATION_PREFIX = 'email:verification:'

const EMAIL_CODE_TTL = 5 * 60 // 验证码 5 分钟
const EMAIL_LIMIT_TTL = 60 * 30 // 30 分钟窗口
const EMAIL_LIMIT_MAX = 3

export class EmailError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EmailError'
  }
}

// 与旧库 mt_rand(100,999).mt_rand(100,999) 一致
function generateEmailCode(): string {
  return `${randomInt(100, 1000)}${randomInt(100, 1000)}`
}

// 发信：默认 log 驱动（对齐本地 Laravel MAIL_MAILER=log）；有 MAIL_WEBHOOK_URL 时 POST 出去
async function deliverMail(to: string, subject: string, body: string): Promise<boolean> {
  const webhook = process.env.MAIL_WEBHOOK_URL?.trim()
  if (webhook) {
    try {
      const res = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, subject, text: body }),
      })
      return res.ok
    }
    catch {
      return false
    }
  }
  // 无 webhook 时写入服务端日志，视为发送成功（本地/测试与 MAIL_MAILER=log 等价）
  console.info(`[mail] to=${to} subject=${subject} body=${body}`)
  return true
}

// POST /sendEmail choice=1 — 对齐 LoginController::sendEmail
export async function sendBindEmailCode(email: string) {
  const redis = getRedis()
  const limitKey = buildRedisKey(EMAIL_LIMIT_PREFIX + email)
  const limitCount = Number((await redis.get(limitKey)) ?? 0)
  if (limitCount >= EMAIL_LIMIT_MAX) throw new EmailError('发送频繁，请稍后重试！')

  const platformName = await getConfigValue('platform_name', process.env.PLATFORM_KEY?.trim() || '')
  const code = generateEmailCode()
  const subject = `${platformName}綁定郵箱通知`
  const body = `【${platformName}】您的驗證碼是：${code}，有效期為5分鐘，請勿與其他人分享此碼。`

  const sent = await deliverMail(email, subject, body)
  if (!sent) throw new EmailError('系统繁忙，稍后再试')

  await redis.incr(limitKey)
  if (!limitCount) await redis.expire(limitKey, EMAIL_LIMIT_TTL)
  await redis.set(buildRedisKey(EMAIL_VERIFICATION_PREFIX + email), code, 'EX', EMAIL_CODE_TTL)
}

// POST /user/bindEmail — 对齐 UserController::bindEmail
export async function bindUserEmail(uid: number, email: string, code: string) {
  const redis = getRedis()
  const cacheKey = buildRedisKey(EMAIL_VERIFICATION_PREFIX + email)
  const emailCode = await redis.get(cacheKey)
  if (!emailCode) throw new EmailError('驗證碼超時，請稍後重試！')
  if (emailCode !== String(code)) throw new EmailError('驗證碼錯誤，請稍後重試！')

  const [user] = await db.select({ uid: mhUser.uid }).from(mhUser).where(eq(mhUser.uid, uid)).limit(1)
  if (!user) throw new EmailError('用戶不存在')

  await db.update(mhUser).set({
    email,
    updateTime: getHongKongNow(),
  }).where(eq(mhUser.uid, uid))

  await redis.del(cacheKey)
}
