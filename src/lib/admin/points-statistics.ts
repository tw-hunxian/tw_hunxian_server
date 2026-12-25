import { sql, type SQL } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { db } from '@/db'
import { getHongKongDateString } from '@/lib/common/hong-kong-time'

const TYPE_ADD = 1
const TYPE_SUB = 2

function num(v: unknown): number {
  return Number(v ?? 0)
}

function fenToYuan(price: unknown): number {
  const p = Math.trunc(num(price))
  if (p <= 0) return 0
  return Math.round((p / 100) * 100) / 100
}

function symbolsFenToYuan(price: unknown): number | string {
  const p = Math.trunc(num(price))
  if (p === 0) return '0'
  return Math.round((p / 100) * 100) / 100
}

function toTs(dateStr: string): string {
  const s = dateStr.trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 00:00:00+08:00`
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) return `${s.replace('T', ' ')}+08:00`
  return s
}

// 旧 PHP 对 endDate 字面拼 ` 23:59:59`；前端已传完整时分秒时再拼会得到非法 timestamptz，PG 报错
function pointsEndTs(endDate: string): string {
  const s = endDate.trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 23:59:59+08:00` // 仅纯日期时补当天结束
  return toTs(s)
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

export type PointsFilter = {
  code?: string
  adminId?: number | string
  type?: number | string
  userIdentity?: number | string
  startDate: string
  endDate: string
}

function buildWhere(f: PointsFilter): SQL[] {
  const parts: SQL[] = []
  if (f.code) parts.push(sql`mu.code = ${f.code}`)
  if (f.adminId !== '' && f.adminId !== undefined && f.adminId !== null && Number(f.adminId) > 0) {
    parts.push(sql`mpl.admin_id = ${Number(f.adminId)}`)
  }
  if (f.type !== '' && f.type !== undefined && f.type !== null && Number(f.type) > 0) {
    parts.push(sql`mpl.type = ${Number(f.type)}`)
  }
  // 对齐旧 `if ($userIdentity >= 0)`：空串在 PHP 里 >=0 为真，会筛到 0
  if (f.userIdentity !== '' && f.userIdentity !== undefined && f.userIdentity !== null && Number(f.userIdentity) >= 0) {
    parts.push(sql`mu.user_identity = ${Number(f.userIdentity)}`)
  }
  if (f.startDate && f.endDate) {
    parts.push(sql`mpl.create_time >= ${toTs(f.startDate)}::timestamptz`)
    parts.push(sql`mpl.create_time <= ${pointsEndTs(f.endDate)}::timestamptz`)
  }
  return parts
}

// 对齐 SaleService::pointsStatistics
export async function pointsStatistics(f: PointsFilter) {
  const where = andWhere(buildWhere(f))
  const rows = await db.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN mpl.type = ${TYPE_ADD} THEN mpl.num ELSE 0 END), 0) AS sum_add_points,
      COALESCE(SUM(CASE WHEN mpl.type = ${TYPE_SUB} THEN mpl.num ELSE 0 END), 0) AS sum_sub_points
    FROM mh_points_log AS mpl
    LEFT JOIN mh_user AS mu ON mu.uid = mpl.uid
    WHERE ${where}
  `)
  const row = rows.rows[0] as { sum_add_points?: number, sum_sub_points?: number } | undefined
  const sumAdd = num(row?.sum_add_points)
  const sumSub = num(row?.sum_sub_points)
  // 对齐旧 round(($add - $sub), 2)
  const sumPoints = Math.round((sumAdd - sumSub) * 100) / 100
  return { sum_add_points: sumAdd, sum_sub_points: sumSub, sum_points: sumPoints }
}

export type PointsRow = {
  code: string
  nickname: string
  phone: string
  before: number
  num: number
  after: number
  type: number
  introduce: string
  create_time: string
}

// 对齐 SaleService::pointsStatisticsList
export async function pointsStatisticsList(page: number, limit: number, f: PointsFilter) {
  const where = andWhere(buildWhere(f))
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_points_log AS mpl
    LEFT JOIN mh_user AS mu ON mpl.uid = mu.uid
    WHERE ${where}
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      mu.code, mu.nickname, mu.phone,
      mpl.before, mpl.num, mpl.after, mpl.type, mpl.introduce, mpl.create_time
    FROM mh_points_log AS mpl
    LEFT JOIN mh_user AS mu ON mpl.uid = mu.uid
    WHERE ${where}
    ORDER BY mpl.create_time DESC, mpl.points_log_id DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list: PointsRow[] = (listRows.rows as Array<Record<string, unknown>>).map(v => ({
    code: String(v.code ?? ''),
    nickname: String(v.nickname ?? ''),
    phone: String(v.phone ?? ''),
    before: num(v.before),
    num: num(v.num),
    after: num(v.after),
    type: num(v.type),
    introduce: String(v.introduce ?? ''),
    create_time: formatTs(v.create_time),
  }))

  return { total, page, limit, list }
}

// 对齐 SaleService::outPointsExcel
export async function outPointsExcel(f: PointsFilter): Promise<Buffer> {
  const listTotal = await pointsStatistics(f)
  const list = await pointsStatisticsList(1, 100000, f)

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('积分流水统计')
  ws.columns = [
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 },
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 30 }, { width: 15 },
  ]

  const h1 = ws.addRow(['', '', '', '', '', '', '总增加金额', '总减少金额', '总金额'])
  h1.font = { bold: true }
  h1.alignment = { vertical: 'middle', horizontal: 'center' }

  // 旧 Excel 汇总行直接写分值，不做 /100（与明细行不一致，保留）
  ws.addRow([
    '', '', '', '', '', '',
    listTotal.sum_add_points,
    listTotal.sum_sub_points,
    listTotal.sum_points,
  ]).alignment = { vertical: 'middle', horizontal: 'center' }

  const h2 = ws.addRow(['用户code', '昵称', '手机号', '变更前金额', '变更金额', '变更后金额', '变更类型', '描述', '变更时间'])
  h2.font = { bold: true }
  h2.alignment = { vertical: 'middle', horizontal: 'center' }

  for (const value of list.list) {
    const row = ws.addRow([
      value.code,
      value.nickname,
      value.phone,
      symbolsFenToYuan(value.before),
      fenToYuan(value.num),
      symbolsFenToYuan(value.after),
      value.type === TYPE_ADD ? '收入' : '支出',
      value.introduce,
      value.create_time,
    ])
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function pointsExcelFilename(startDate: string, endDate: string): string {
  if (startDate && endDate) {
    const a = startDate.slice(0, 10).replace(/-/g, '')
    const b = endDate.slice(0, 10).replace(/-/g, '')
    return `${a}_${b}Points.xlsx`
  }
  return `${getHongKongDateString().replace(/-/g, '')}Points.xlsx`
}
