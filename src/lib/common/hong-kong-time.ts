import { sql, type AnyColumn } from 'drizzle-orm'

export const HONG_KONG_TZ = 'Asia/Hong_Kong' // 业务统一采用香港墙钟（UTC+8）

function formatHkParts(date: Date): { y: string, m: string, d: string, h: string, min: string, s: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: HONG_KONG_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00'
  const h = get('hour') === '24' ? '00' : get('hour') // 部分环境午夜会返回 24
  return { y: get('year'), m: get('month'), d: get('day'), h, min: get('minute'), s: get('second') }
}

export function getHongKongNow(): Date {
  return new Date(toHongKongTimestamp(new Date()))
}

export function toHongKongTimestamp(input: Date | string | number): string {
  const date = input instanceof Date ? input : new Date(input)
  const { y, m, d, h, min, s } = formatHkParts(date)
  return `${y}-${m}-${d}T${h}:${min}:${s}+08:00`
}

export function getHongKongDateString(input: Date | number = new Date()): string {
  const date = input instanceof Date ? input : new Date(input)
  const { y, m, d } = formatHkParts(date)
  return `${y}-${m}-${d}`
}

export function getHongKongYesterdayEndUnix(): number {
  const today = getHongKongDateString()
  const todayStartMs = Date.parse(`${today}T00:00:00+08:00`)
  return Math.floor((todayStartMs - 1000) / 1000) // 昨天 23:59:59 的秒级时间戳
}

export function parseDbTimestamp(value: Date | string | null | undefined): Date | null {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

export function parseHongKongDatetimeLocal(value: string): Date | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T')
  const withSeconds = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized) ? `${normalized}:00` : normalized
  const hasOffset = /(Z|[+-]\d{2}:\d{2})$/i.test(withSeconds)
  const d = new Date(hasOffset ? withSeconds : `${withSeconds}+08:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

export function dbTimestampLte(col: AnyColumn, value: Date | string) {
  return sql`${col} <= ${toHongKongTimestamp(value)}::timestamptz`
}

export function dbTimestampLt(col: AnyColumn, value: Date | string) {
  return sql`${col} < ${toHongKongTimestamp(value)}::timestamptz`
}

export function dbTimestampGte(col: AnyColumn, value: Date | string) {
  return sql`${col} >= ${toHongKongTimestamp(value)}::timestamptz`
}

export function dbTimestampGt(col: AnyColumn, value: Date | string) {
  return sql`${col} > ${toHongKongTimestamp(value)}::timestamptz`
}
