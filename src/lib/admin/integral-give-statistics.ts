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

export type IntegralGiveFilter = {
  senderCode?: string
  recipientCode?: string
  startTime?: string
  endTime?: string
}

export type IntegralGiveRow = {
  sender_name: string
  recipient_name: string
  sender_code: string
  recipient_code: string
  num: number
  create_time: string
}

// 对齐 IntegralGiveModel::getIntegralGiveList
export async function getIntegralGiveList(
  page: number,
  limit: number,
  f: IntegralGiveFilter,
) {
  const parts: SQL[] = []
  if (f.senderCode) parts.push(sql`bmu.code = ${f.senderCode}`)
  if (f.recipientCode) parts.push(sql`cmu.code = ${f.recipientCode}`)
  if (f.startTime && f.endTime) {
    parts.push(sql`mm.create_time >= ${toTs(f.startTime)}::timestamptz`)
    parts.push(sql`mm.create_time <= ${toTs(f.endTime)}::timestamptz`)
  }
  const where = andWhere(parts)
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_integral_give AS mm
    LEFT JOIN mh_user AS bmu ON bmu.uid = mm.sender_id
    LEFT JOIN mh_user AS cmu ON cmu.uid = mm.recipient_id
    WHERE ${where}
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      bmu.nickname AS sender_name,
      cmu.nickname AS recipient_name,
      bmu.code AS sender_code,
      cmu.code AS recipient_code,
      mm.num,
      mm.create_time
    FROM mh_integral_give AS mm
    LEFT JOIN mh_user AS bmu ON bmu.uid = mm.sender_id
    LEFT JOIN mh_user AS cmu ON cmu.uid = mm.recipient_id
    WHERE ${where}
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list: IntegralGiveRow[] = (listRows.rows as Array<Record<string, unknown>>).map(v => ({
    sender_name: String(v.sender_name ?? ''),
    recipient_name: String(v.recipient_name ?? ''),
    sender_code: String(v.sender_code ?? ''),
    recipient_code: String(v.recipient_code ?? ''),
    num: num(v.num),
    create_time: formatTs(v.create_time),
  }))

  return { total, page, limit, list }
}
