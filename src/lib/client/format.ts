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

export function fenToYuan(fen: number | null | undefined): number {
  const num = Number(fen ?? 0)
  return Number((num / 100).toFixed(2))
}

// 对应 PHP ceilToFenOrYuan(bcdiv(bcmul($price, $discounts_rate), 10), true)：分转元后向上取整到分
export function calcDiscountPriceYuan(priceFen: number, discountsRate: number): number {
  const discountedFen = Math.ceil((priceFen * discountsRate) / 10)
  return fenToYuan(discountedFen)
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
