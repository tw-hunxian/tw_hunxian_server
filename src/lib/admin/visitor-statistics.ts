import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'

function num(v: unknown): number {
  return Number(v ?? 0)
}

function toTs(dateStr: string): string {
  const s = dateStr.trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 00:00:00+08:00`
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) return `${s.replace('T', ' ')}+08:00`
  return s
}

function formatTs(v: unknown): string {
  if (v == null || v === '') return ''
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    return v.replace('T', ' ').replace(/\+08:00$/, '').slice(0, 19)
  }
  const d = v instanceof Date ? v : new Date(String(v))
  if (Number.isNaN(d.getTime())) return String(v)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '00'
  const h = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')} ${h}:${get('minute')}:${get('second')}`
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

export type VisitorFilter = {
  page: number
  limit: number
  startDate?: string
  endDate?: string
  ip?: string
}

// 对齐 VisitorRecordsModel::getList
export async function getVisitorList(f: VisitorFilter) {
  const parts: SQL[] = []
  if (f.startDate) parts.push(sql`create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`create_time <= ${toTs(f.endDate)}::timestamptz`)
  if (f.ip) parts.push(sql`ip = ${f.ip}`) // 旧逻辑 exact match，非 like
  const where = andWhere(parts)
  const offset = (f.page - 1) * f.limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_visitor_records
    WHERE ${where}
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT ip, create_time
    FROM mh_visitor_records
    WHERE ${where}
    ORDER BY visitor_records_id DESC
    OFFSET ${offset} LIMIT ${f.limit}
  `)

  const list = (listRows.rows as Array<Record<string, unknown>>).map(v => ({
    ip: String(v.ip ?? ''),
    create_time: formatTs(v.create_time),
  }))

  return { total, page: f.page, limit: f.limit, list }
}
