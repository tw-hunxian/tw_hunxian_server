import 'server-only'
import { randomInt } from 'node:crypto'
import { AREA_HONG_KONG } from '@/lib/client/area-code'
import { getConfigValue } from '@/lib/client/boxes'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

// Redis 键名与旧库 functions.php 保持一致
export const SMS_LIMIT_PREFIX = 'sms:limit:' // 发码次数限制
export const SMS_LOGIN_PREFIX = 'sms:login:' // 登录验证码
export const SMS_LOGIN_ERROR_COUNT_PREFIX = 'sms:login:error:count:' // 登录验证码错误次数
export const SEND_SMS_ERROR_KEY = 'send:sms:error' // 短信平台异常标记

const SMS_CODE_TTL = 5 * 60 // 验证码 5 分钟有效
const SMS_LIMIT_TTL = 60 * 30 // 次数统计 30 分钟窗口
const SMS_LIMIT_MAX = 3 // 30 分钟内最多发 3 次
const SMS_ERROR_COUNT_TTL = 300 // 错误次数统计 5 分钟窗口
const SMS_ERROR_COUNT_MAX = 3 // 错误 3 次后作废验证码
const SEND_SMS_ERROR_TTL = 7200 // 平台异常标记保留 2 小时

// 生成 6 位验证码：两段 100~999 拼接，与旧库 mt_rand(100,999).mt_rand(100,999) 一致
export function generateSmsCode(): string {
  return `${randomInt(100, 1000)}${randomInt(100, 1000)}`
}

// 开发环境白名单手机号直接用固定验证码，对应旧库 env USER_PHONE_WHITELIST
function readPhoneWhitelist(): Record<string, string | number> {
  try {
    const parsed = JSON.parse(process.env.USER_PHONE_WHITELIST || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  }
  catch {
    return {}
  }
}

// 旧库 SmsService::verifyCode：白名单命中则只比对固定码，否则比对 Redis 中的验证码
export async function verifySmsCode(phone: string, code: string): Promise<boolean> {
  const whitelist = readPhoneWhitelist()
  if (Object.prototype.hasOwnProperty.call(whitelist, phone)) {
    return String(whitelist[phone]) === String(code)
  }

  const redis = getRedis()
  const verifyCode = await redis.get(buildRedisKey(SMS_LOGIN_PREFIX + phone))
  if (!verifyCode) return false
  if (verifyCode !== String(code)) {
    await recordVerifyError(phone)
    return false
  }
  return true
}

// 验证码错误计数：累计超过阈值后删除验证码，强制重新获取
async function recordVerifyError(phone: string): Promise<void> {
  const redis = getRedis()
  const countKey = buildRedisKey(SMS_LOGIN_ERROR_COUNT_PREFIX + phone)
  const count = Number((await redis.get(countKey)) ?? 0)
  if (count >= SMS_ERROR_COUNT_MAX) {
    await redis.del(buildRedisKey(SMS_LOGIN_PREFIX + phone))
  }
  await redis.incr(countKey)
  await redis.expire(countKey, SMS_ERROR_COUNT_TTL)
}

// 读取发码次数，供路由层判断是否超过 30 分钟内 3 次
export async function getSendLimitCount(phone: string): Promise<number> {
  return Number((await getRedis().get(buildRedisKey(SMS_LIMIT_PREFIX + phone))) ?? 0)
}

// 发码成功后记录次数；首次计数时设置 30 分钟窗口（与旧库 incr + 首次 expire 一致）
export async function recordSendSuccess(phone: string, previousCount: number, code: string): Promise<void> {
  const redis = getRedis()
  const limitKey = buildRedisKey(SMS_LIMIT_PREFIX + phone)
  await redis.incr(limitKey)
  if (!previousCount) await redis.expire(limitKey, SMS_LIMIT_TTL)
  await redis.set(buildRedisKey(SMS_LOGIN_PREFIX + phone), code, 'EX', SMS_CODE_TTL)
}

// 短信平台异常时写入标记，2 小时内有效（旧库写入后由告警链路消费，告警未迁移）
export async function markSendPlatformError(): Promise<void> {
  await getRedis().set(buildRedisKey(SEND_SMS_ERROR_KEY), '1', 'EX', SEND_SMS_ERROR_TTL)
}

// 按区号选择短信通道：香港走 Webhost，其余（台湾）走 Every8d，与旧库 sendSms 一致
export async function sendSmsByArea(areaCode: string, phone: string, code: string): Promise<boolean> {
  if (areaCode === AREA_HONG_KONG) return sendByWebhost(phone, code)
  return sendByEvery8d(phone, code)
}

// 短信内容模板与旧库 Every8d / Webhost 完全一致
function buildSmsMessage(appName: string, code: string): string {
  return `【${appName}】您的驗證碼：${code}, 該驗證碼5分鐘內有效，請勿洩漏於他人`
}

async function getPlatformName(): Promise<string> {
  return getConfigValue('platform_name', process.env.PLATFORM_KEY ?? '')
}

// 账号配置存放于 mh_config（与旧库 ConfigModel 相同），缺失时直接抛错；
// 旧库构造函数里的异常不在 sendCode 的 try 内，所以这里同样不吞掉
async function loadProviderConfig(name: string, errorPrefix: string, userKey: string, pwdKey: string): Promise<Record<string, string>> {
  const raw = await getConfigValue(name, '')
  if (!raw) throw new Error(`系統异常，請稍後重試！[${errorPrefix}000]`)
  const parsed = JSON.parse(raw)
  if (!parsed?.[userKey] || !parsed?.[pwdKey]) throw new Error(`系統异常，請稍後重試！[${errorPrefix}001]`)
  return parsed as Record<string, string>
}

// Every8d：返回首段为 -99 视为失败，与旧库 postRequest 解析规则一致；请求异常统一视为失败（旧库 sendCode 的 try 行为）
async function sendByEvery8d(phone: string, code: string): Promise<boolean> {
  const config = await loadProviderConfig('e8d_sms', '920', 'UID', 'PWD')
  const appName = await getPlatformName()
  try {
    const body = new URLSearchParams({
      UID: config.UID,
      PWD: config.PWD,
      MSG: buildSmsMessage(appName, code),
      DEST: phone,
    })
    const response = await fetch('https://new.e8d.tw/API21/HTTP/SendSMS.ashx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      cache: 'no-store',
    })
    if (response.status !== 200) return false
    const content = await response.text()
    const parts = content.split(',')
    return parts[0] !== '-99'
  }
  catch {
    return false
  }
}

// Webhost：XML 中 <State> 为 1 才算成功，与旧库 postRequest 一致；请求异常统一视为失败
async function sendByWebhost(phone: string, code: string): Promise<boolean> {
  const config = await loadProviderConfig('webhost_sms', '930', 'Username', 'Password')
  const appName = await getPlatformName()
  try {
    const body = new URLSearchParams({
      Username: config.Username,
      Password: config.Password,
      Telephone: phone,
      UserDefineNo: '',
      Hex: '',
      Message: buildSmsMessage(appName, code),
      Sender: appName,
    })
    const response = await fetch('https://api3.ablemobile.com/service/smsapi.asmx/SendSMS', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      cache: 'no-store',
    })
    if (response.status !== 200) return false
    const content = await response.text()
    const matched = content.match(/<State>(\d+)<\/State>/)
    return Boolean(matched && matched[1] === '1')
  }
  catch {
    return false
  }
}
