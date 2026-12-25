// 1:1 迁移自 tw_backend/app/Helpers/functions.php：fenToYuan / ceilToFenOrYuan / getFullPath
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhConfig } from '@/db/schema'

// source_domain_name 基本不变，缓存 60 秒，避免每个接口请求都查一次 mh_config
const DOMAIN_CACHE_MS = 60_000
let domainCache: { value: string, expireAt: number } | null = null

// 读取 mh_config.source_domain_name（与 tw_backend GlobalService::fullPath 同源），未配置时返回空串
export async function getSourceDomainName(): Promise<string> {
  const now = Date.now()
  if (domainCache && domainCache.expireAt > now) return domainCache.value

  const [row] = await db
    .select({ value: mhConfig.value })
    .from(mhConfig)
    .where(eq(mhConfig.name, 'source_domain_name'))
    .limit(1)
  const value = (row?.value ?? '').trim()
  domainCache = { value, expireAt: now + DOMAIN_CACHE_MS }
  return value
}

// 对齐 PHP fenToYuan($price, $scale = null)：intval 后 bcdiv；默认 scale=2 保持 C 端展示小数；传 null/0 对齐 PHP 默认整数元
export function fenToYuan(fen: number | null | undefined, scale: number | null = 2): number {
  const num = Math.trunc(Number(fen ?? 0))
  if (num <= 0) return 0
  if (scale === null || scale === 0) return Math.trunc(num / 100)
  return Number((num / 100).toFixed(scale))
}

// 对应 PHP yuanToFen：元→分；≤0 返回 0（bcmul scale 2 后当数字用）
export function yuanToFen(yuan: number | string | null | undefined): number {
  const num = Number(yuan ?? 0)
  if (!(num > 0)) return 0
  return Number((num * 100).toFixed(2))
}

// 对应 PHP intToPercentage：概率整数 /1000，保留 3 位小数
export function intToPercentage(probability: number | null | undefined): number {
  const num = Number(probability ?? 0)
  if (!(num > 0)) return 0
  return Number((num / 1000).toFixed(3))
}

// 对应 PHP percentageToInt：百分比 ×1000，对齐 bcmul 默认 scale 0 截断
export function percentageToInt(probability: number | string | null | undefined): number {
  const num = Number(probability ?? 0)
  if (!(num > 0)) return 0
  return Math.trunc(Number((num * 1000).toFixed(10)))
}


// 对齐 PHP bcmul：整数分 × 倍率，截断为整数分（避免 JS float）
export function bcMulInt(a: number, b: number): number {
  return Math.trunc(Number(a) || 0) * Math.trunc(Number(b) || 0)
}

// 对齐 PHP bcdiv(bcmul(a, rate), 10)：先乘再 /10 截断（与 bc scale 默认截断一致后再交给 ceil）
export function bcMulDiv10(a: number, rate: number): number {
  const left = Math.trunc(Number(a) || 0)
  // rate 可能为 9.5 这类小数，先 ×100 再除避免 float 误差
  const rateFen = Math.round(Number(rate) * 100)
  return Math.trunc((left * rateFen) / 1000)
}

// 对齐 PHP ceilToFenOrYuan：分向上取整到元；returnAsYuan=true 返回元整数
export function ceilToFenOrYuan(price: number, returnAsYuan = false): number {
  const fen = Math.trunc(Number(price) || 0)
  if (fen <= 0) return 0
  const roundedYuan = Math.ceil(fen / 100)
  return returnAsYuan ? roundedYuan : roundedYuan * 100
}

// 对应 PHP ceilToFenOrYuan(bcdiv(bcmul($price, $discounts_rate), 10), true)
export function calcDiscountPriceYuan(priceFen: number, discountsRate: number): number {
  return ceilToFenOrYuan(bcMulDiv10(priceFen, discountsRate), true)
}

// domain 由调用方先通过 getSourceDomainName() 取得；为空时与 PHP 一致，原样返回相对路径
export function getFullPath(path: string | null | undefined, domain: string = ''): string {
  if (!path) return ''
  // 已是完整地址（如广告外链、历史数据）直接返回，不再拼接域名
  if (/^https?:\/\//i.test(path)) return path
  const base = domain.trim().replace(/\/+$/, '')
  if (!base) return path
  const cleanPath = path.startsWith('/') ? path : `/${path}`
  return `${base}${cleanPath}`
}
