import { sql, type SQL } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { db } from '@/db'
import { getHongKongDateString } from '@/lib/common/hong-kong-time'

const ACTIVITY_SEND = 12 // IntegralLog ACTIVITY_SEND
const PLATFORM_RECHARGE = 13 // IntegralLog PLATFORM_RECHARGE
const BOX_ACTIVITY_SEND = 1 // BoxCoinLog ACTIVITY_SEND
const TYPE_ADD = 1
const TYPE_SUB = 2
const COMMON_USER = 0

function num(v: unknown): number {
  return Number(v ?? 0)
}

function fenToYuan(price: unknown): number {
  const p = Math.trunc(num(price))
  if (p <= 0) return 0
  return Math.round((p / 100) * 100) / 100
}

// 对齐 SaleService::symbolsFenToYuan（含负数）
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

// 旧 PHP：`$endDate . ' 23:59:59'`；UI 多为 YYYY-MM-DD
function toEndTs(endDate: string): string {
  const s = endDate.trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 23:59:59+08:00`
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

export type GiveFilter = {
  code?: string
  adminId?: number | string
  startDate: string
  endDate: string
}

function giveWhereIntegral(f: GiveFilter): SQL[] {
  const parts: SQL[] = [sql`mu.user_identity = ${COMMON_USER}`]
  if (f.startDate && f.endDate) {
    parts.push(sql`mil.create_time >= ${toTs(f.startDate)}::timestamptz`)
    parts.push(sql`mil.create_time <= ${toEndTs(f.endDate)}::timestamptz`)
  }
  if (f.adminId !== '' && f.adminId !== undefined && f.adminId !== null && Number(f.adminId) > 0) {
    parts.push(sql`mil.admin_id = ${Number(f.adminId)}`)
  }
  if (f.code) parts.push(sql`mu.code = ${f.code}`)
  return parts
}

function giveWhereBoxCoin(f: GiveFilter): SQL[] {
  const parts: SQL[] = [sql`mu.user_identity = ${COMMON_USER}`]
  if (f.startDate && f.endDate) {
    parts.push(sql`mbcl.create_time >= ${toTs(f.startDate)}::timestamptz`)
    parts.push(sql`mbcl.create_time <= ${toEndTs(f.endDate)}::timestamptz`)
  }
  if (f.adminId !== '' && f.adminId !== undefined && f.adminId !== null && Number(f.adminId) > 0) {
    parts.push(sql`mbcl.admin_id = ${Number(f.adminId)}`)
  }
  if (f.code) parts.push(sql`mu.code = ${f.code}`)
  return parts
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

export type GiveSummary = {
  add_activity_integral_sum: number
  reduce_activity_integral_sum: number
  add_platform_integral_sum: number
  reduce_platform_integral_sum: number
  total_integral: number
}

export async function giveStatistics(f: GiveFilter): Promise<GiveSummary> {
  const where = andWhere(giveWhereIntegral(f))
  const rows = await db.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN mil.type = ${TYPE_ADD} AND mil.source_id = ${ACTIVITY_SEND} THEN mil.num ELSE 0 END), 0) AS add_activity_integral_sum,
      COALESCE(SUM(CASE WHEN mil.type = ${TYPE_SUB} AND mil.source_id = ${ACTIVITY_SEND} THEN mil.num ELSE 0 END), 0) AS reduce_activity_integral_sum,
      COALESCE(SUM(CASE WHEN mil.type = ${TYPE_ADD} AND mil.source_id = ${PLATFORM_RECHARGE} THEN mil.num ELSE 0 END), 0) AS add_platform_integral_sum,
      COALESCE(SUM(CASE WHEN mil.type = ${TYPE_SUB} AND mil.source_id = ${PLATFORM_RECHARGE} THEN mil.num ELSE 0 END), 0) AS reduce_platform_integral_sum
    FROM mh_integral_log AS mil
    LEFT JOIN mh_user AS mu ON mu.uid = mil.uid
    WHERE ${where}
  `)
  const r = (rows.rows[0] ?? {}) as Record<string, unknown>
  const addA = num(r.add_activity_integral_sum)
  const reduceA = num(r.reduce_activity_integral_sum)
  const addP = num(r.add_platform_integral_sum)
  const reduceP = num(r.reduce_platform_integral_sum)
  return {
    add_activity_integral_sum: addA,
    reduce_activity_integral_sum: reduceA,
    add_platform_integral_sum: addP,
    reduce_platform_integral_sum: reduceP,
    total_integral: addA + addP - reduceA - reduceP,
  }
}

export async function giveBoxCoinStatistics(f: GiveFilter): Promise<GiveSummary> {
  const where = andWhere(giveWhereBoxCoin(f))
  const rows = await db.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN mbcl.type = ${TYPE_ADD} AND mbcl.source_id = ${BOX_ACTIVITY_SEND} THEN mbcl.num ELSE 0 END), 0) AS add_activity_integral_sum,
      COALESCE(SUM(CASE WHEN mbcl.type = ${TYPE_SUB} AND mbcl.source_id = ${BOX_ACTIVITY_SEND} THEN mbcl.num ELSE 0 END), 0) AS reduce_activity_integral_sum,
      0 AS add_platform_integral_sum,
      0 AS reduce_platform_integral_sum
    FROM mh_box_coin_log AS mbcl
    LEFT JOIN mh_user AS mu ON mu.uid = mbcl.uid
    WHERE ${where}
  `)
  const r = (rows.rows[0] ?? {}) as Record<string, unknown>
  const addA = num(r.add_activity_integral_sum)
  const reduceA = num(r.reduce_activity_integral_sum)
  return {
    add_activity_integral_sum: addA,
    reduce_activity_integral_sum: reduceA,
    add_platform_integral_sum: 0,
    reduce_platform_integral_sum: 0,
    total_integral: addA - reduceA,
  }
}

export type GiveListRow = {
  adminname: string
  username: string
  phone: string
  code: string
  add_activity_integral_sum: number
  reduce_activity_integral_sum: number
  add_platform_integral_sum: number
  reduce_platform_integral_sum: number
}

export async function giveStatisticsList(page: number, limit: number, f: GiveFilter) {
  const where = andWhere([
    ...giveWhereIntegral(f),
    sql`mil.source_id IN (${ACTIVITY_SEND}, ${PLATFORM_RECHARGE})`,
  ])
  const offset = (page - 1) * limit

  // 对齐旧 count($db->get()->toArray())：按 uid 分组后计数
  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM (
      SELECT mil.uid
      FROM mh_integral_log AS mil
      LEFT JOIN mh_user AS mu ON mu.uid = mil.uid
      LEFT JOIN mh_admin AS ma ON ma.admin_id = mil.admin_id
      WHERE ${where}
      GROUP BY mil.uid
    ) t
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      MAX(ma.nickname) AS adminname,
      MAX(mu.nickname) AS username,
      MAX(mu.phone) AS phone,
      MAX(mu.code) AS code,
      COALESCE(SUM(CASE WHEN mil.type = ${TYPE_ADD} AND mil.source_id = ${ACTIVITY_SEND} THEN mil.num ELSE 0 END), 0) AS add_activity_integral_sum,
      COALESCE(SUM(CASE WHEN mil.type = ${TYPE_SUB} AND mil.source_id = ${ACTIVITY_SEND} THEN mil.num ELSE 0 END), 0) AS reduce_activity_integral_sum,
      COALESCE(SUM(CASE WHEN mil.type = ${TYPE_ADD} AND mil.source_id = ${PLATFORM_RECHARGE} THEN mil.num ELSE 0 END), 0) AS add_platform_integral_sum,
      COALESCE(SUM(CASE WHEN mil.type = ${TYPE_SUB} AND mil.source_id = ${PLATFORM_RECHARGE} THEN mil.num ELSE 0 END), 0) AS reduce_platform_integral_sum
    FROM mh_integral_log AS mil
    LEFT JOIN mh_user AS mu ON mu.uid = mil.uid
    LEFT JOIN mh_admin AS ma ON ma.admin_id = mil.admin_id
    WHERE ${where}
    GROUP BY mil.uid
    ORDER BY mil.uid DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list: GiveListRow[] = (listRows.rows as Array<Record<string, unknown>>).map(v => ({
    adminname: String(v.adminname ?? ''),
    username: String(v.username ?? ''),
    phone: String(v.phone ?? ''),
    code: String(v.code ?? ''),
    add_activity_integral_sum: num(v.add_activity_integral_sum),
    reduce_activity_integral_sum: num(v.reduce_activity_integral_sum),
    add_platform_integral_sum: num(v.add_platform_integral_sum),
    reduce_platform_integral_sum: num(v.reduce_platform_integral_sum),
  }))
  return { page, limit, total, list }
}

export async function giveBoxCoinStatisticsList(page: number, limit: number, f: GiveFilter) {
  const where = andWhere([
    ...giveWhereBoxCoin(f),
    sql`mbcl.source_id = ${BOX_ACTIVITY_SEND}`,
  ])
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM (
      SELECT mbcl.uid
      FROM mh_box_coin_log AS mbcl
      LEFT JOIN mh_user AS mu ON mu.uid = mbcl.uid
      LEFT JOIN mh_admin AS ma ON ma.admin_id = mbcl.admin_id
      WHERE ${where}
      GROUP BY mbcl.uid
    ) t
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      MAX(ma.nickname) AS adminname,
      MAX(mu.nickname) AS username,
      MAX(mu.phone) AS phone,
      MAX(mu.code) AS code,
      COALESCE(SUM(CASE WHEN mbcl.type = ${TYPE_ADD} AND mbcl.source_id = ${BOX_ACTIVITY_SEND} THEN mbcl.num ELSE 0 END), 0) AS add_activity_integral_sum,
      COALESCE(SUM(CASE WHEN mbcl.type = ${TYPE_SUB} AND mbcl.source_id = ${BOX_ACTIVITY_SEND} THEN mbcl.num ELSE 0 END), 0) AS reduce_activity_integral_sum,
      0 AS add_platform_integral_sum,
      0 AS reduce_platform_integral_sum
    FROM mh_box_coin_log AS mbcl
    LEFT JOIN mh_user AS mu ON mu.uid = mbcl.uid
    LEFT JOIN mh_admin AS ma ON ma.admin_id = mbcl.admin_id
    WHERE ${where}
    GROUP BY mbcl.uid
    ORDER BY mbcl.uid DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list: GiveListRow[] = (listRows.rows as Array<Record<string, unknown>>).map(v => ({
    adminname: String(v.adminname ?? ''),
    username: String(v.username ?? ''),
    phone: String(v.phone ?? ''),
    code: String(v.code ?? ''),
    add_activity_integral_sum: num(v.add_activity_integral_sum),
    reduce_activity_integral_sum: num(v.reduce_activity_integral_sum),
    add_platform_integral_sum: 0,
    reduce_platform_integral_sum: 0,
  }))
  return { page, limit, total, list }
}

export type GiveRecordRow = {
  adminname: string
  username: string
  phone: string
  code: string
  integral_log_id?: number
  box_coin_log_id?: number
  num: number
  introduce: string
  remark: string
  create_time: string
}

export async function giveStatisticsRecord(page: number, limit: number, f: GiveFilter) {
  const where = andWhere([
    ...giveWhereIntegral(f),
    sql`mil.source_id IN (${ACTIVITY_SEND}, ${PLATFORM_RECHARGE})`,
  ])
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_integral_log AS mil
    LEFT JOIN mh_user AS mu ON mu.uid = mil.uid
    LEFT JOIN mh_admin AS ma ON ma.admin_id = mil.admin_id
    WHERE ${where}
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      ma.nickname AS adminname,
      mu.nickname AS username,
      mu.phone,
      mu.code,
      mil.integral_log_id,
      mil.num,
      mil.introduce,
      mil.remark,
      mil.create_time
    FROM mh_integral_log AS mil
    LEFT JOIN mh_user AS mu ON mu.uid = mil.uid
    LEFT JOIN mh_admin AS ma ON ma.admin_id = mil.admin_id
    WHERE ${where}
    ORDER BY mil.create_time DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list: GiveRecordRow[] = (listRows.rows as Array<Record<string, unknown>>).map(v => ({
    adminname: String(v.adminname ?? ''),
    username: String(v.username ?? ''),
    phone: String(v.phone ?? ''),
    code: String(v.code ?? ''),
    integral_log_id: num(v.integral_log_id),
    num: num(v.num),
    introduce: String(v.introduce ?? ''),
    remark: String(v.remark ?? ''),
    create_time: formatTs(v.create_time),
  }))
  return { page, limit, total, list }
}

export async function giveBoxCoinStatisticsRecord(page: number, limit: number, f: GiveFilter) {
  const where = andWhere([
    ...giveWhereBoxCoin(f),
    sql`mbcl.source_id = ${BOX_ACTIVITY_SEND}`,
  ])
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_box_coin_log AS mbcl
    LEFT JOIN mh_user AS mu ON mu.uid = mbcl.uid
    LEFT JOIN mh_admin AS ma ON ma.admin_id = mbcl.admin_id
    WHERE ${where}
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      ma.nickname AS adminname,
      mu.nickname AS username,
      mu.phone,
      mu.code,
      mbcl.box_coin_log_id,
      mbcl.num,
      mbcl.introduce,
      mbcl.remark,
      mbcl.create_time
    FROM mh_box_coin_log AS mbcl
    LEFT JOIN mh_user AS mu ON mu.uid = mbcl.uid
    LEFT JOIN mh_admin AS ma ON ma.admin_id = mbcl.admin_id
    WHERE ${where}
    ORDER BY mbcl.create_time DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list: GiveRecordRow[] = (listRows.rows as Array<Record<string, unknown>>).map(v => ({
    adminname: String(v.adminname ?? ''),
    username: String(v.username ?? ''),
    phone: String(v.phone ?? ''),
    code: String(v.code ?? ''),
    box_coin_log_id: num(v.box_coin_log_id),
    num: num(v.num),
    introduce: String(v.introduce ?? ''),
    remark: String(v.remark ?? ''),
    create_time: formatTs(v.create_time),
  }))
  return { page, limit, total, list }
}

async function buildGiveListExcel(summary: GiveSummary, list: GiveListRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('赠送统计')
  ws.columns = [
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 },
    { width: 15 }, { width: 18 }, { width: 18 }, { width: 18 },
  ]

  const h1 = ws.addRow(['', '', '', '活动增加', '活动扣除', '平台充值', '平台扣除', '总计'])
  h1.font = { bold: true }
  h1.alignment = { vertical: 'middle', horizontal: 'center' }

  ws.addRow([
    '', '', '',
    fenToYuan(summary.add_activity_integral_sum),
    fenToYuan(summary.reduce_activity_integral_sum),
    fenToYuan(summary.add_platform_integral_sum),
    fenToYuan(summary.reduce_platform_integral_sum),
    symbolsFenToYuan(summary.total_integral),
  ]).alignment = { vertical: 'middle', horizontal: 'center' }

  const h2 = ws.addRow(['用户code', '昵称', '手机号', '活动增加', '活动扣除', '平台充值', '平台扣除', '总计'])
  h2.font = { bold: true }
  h2.alignment = { vertical: 'middle', horizontal: 'center' }

  for (const value of list) {
    const total =
      value.add_activity_integral_sum + value.add_platform_integral_sum
      - value.reduce_activity_integral_sum - value.reduce_platform_integral_sum
    const row = ws.addRow([
      value.code,
      value.username,
      value.phone,
      fenToYuan(value.add_activity_integral_sum),
      fenToYuan(value.reduce_activity_integral_sum),
      fenToYuan(value.add_platform_integral_sum),
      fenToYuan(value.reduce_platform_integral_sum),
      symbolsFenToYuan(total),
    ])
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export async function outGiveExcel(f: GiveFilter): Promise<Buffer> {
  const summary = await giveStatistics(f)
  const { list } = await giveStatisticsList(1, 100000, f)
  return buildGiveListExcel(summary, list)
}

export async function outBoxCoinGiveExcel(f: GiveFilter): Promise<Buffer> {
  const summary = await giveBoxCoinStatistics(f)
  const { list } = await giveBoxCoinStatisticsList(1, 100000, f)
  return buildGiveListExcel(summary, list)
}

async function buildGiveRecordExcel(summary: GiveSummary, list: GiveRecordRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('赠送记录')
  ws.columns = [
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 },
  ]

  const h1 = ws.addRow(['活动增加', '活动扣除', '平台充值', '平台扣除', '总计'])
  h1.font = { bold: true }
  h1.alignment = { vertical: 'middle', horizontal: 'center' }

  ws.addRow([
    fenToYuan(summary.add_activity_integral_sum),
    fenToYuan(summary.reduce_activity_integral_sum),
    fenToYuan(summary.add_platform_integral_sum),
    fenToYuan(summary.reduce_platform_integral_sum),
    symbolsFenToYuan(summary.total_integral),
  ]).alignment = { vertical: 'middle', horizontal: 'center' }

  const h2 = ws.addRow(['用户code', '昵称', '手机号', '变更积分', '描述'])
  h2.font = { bold: true }
  h2.alignment = { vertical: 'middle', horizontal: 'center' }

  for (const value of list) {
    const row = ws.addRow([
      value.code,
      value.username,
      value.phone,
      fenToYuan(value.num),
      value.introduce,
    ])
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export async function outGiveRecordExcel(f: GiveFilter): Promise<Buffer> {
  const summary = await giveStatistics(f)
  const { list } = await giveStatisticsRecord(1, 100000, f)
  return buildGiveRecordExcel(summary, list)
}

export async function outBoxCoinGiveRecordExcel(f: GiveFilter): Promise<Buffer> {
  const summary = await giveBoxCoinStatistics(f)
  const { list } = await giveBoxCoinStatisticsRecord(1, 100000, f)
  return buildGiveRecordExcel(summary, list)
}

export function giveExcelFilename(startDate: string, endDate: string, kind: 'Give' | 'GiveRecord'): string {
  if (startDate && endDate) {
    const a = startDate.slice(0, 10).replace(/-/g, '')
    const b = endDate.slice(0, 10).replace(/-/g, '')
    return `${a}_${b}${kind}.xlsx`
  }
  return `${getHongKongDateString().replace(/-/g, '')}${kind}.xlsx`
}
