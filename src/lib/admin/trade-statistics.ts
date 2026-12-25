import { sql, type SQL } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { db } from '@/db'
import { getHongKongDateString } from '@/lib/common/hong-kong-time'

const STATUS_NORMAL = 0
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

export type TradeFilter = {
  code?: string
  type?: number | string
  userIdentity?: number | string
  startDate: string
  endDate: string
  orderNo?: string
  tradeNo?: string
}

// 对齐 OrderModel::getOrderSourceBySid
export function getOrderSourceBySid(sourceId: unknown): string {
  switch (String(sourceId)) {
    case '1': return '无限赏'
    case '2': return '一番赏'
    case '3': return '官方商城'
    case '4': return 'DIY'
    case '5': return '闯关'
    case '6': return '箱子'
    case '7': return '钥匙赏'
    case '8': return '魔王赏'
    case '9': return '对对碰'
    case '30': return '邮费'
    case '100': return '充值'
    default: return '无限赏'
  }
}

function coinBaseWhere(f: TradeFilter): SQL[] {
  const parts: SQL[] = [sql`u.status = ${STATUS_NORMAL}`]
  if (f.code) parts.push(sql`u.code = ${f.code}`)
  // 对齐旧 `if ($userIdentity >= 0)`：空串不筛；0 也筛普通账号
  if (f.userIdentity !== '' && f.userIdentity !== undefined && f.userIdentity !== null && Number(f.userIdentity) >= 0) {
    parts.push(sql`u.user_identity = ${Number(f.userIdentity)}`)
  }
  return parts
}

function integralWhere(f: TradeFilter): SQL[] {
  const parts = coinBaseWhere(f)
  if (f.type !== '' && f.type !== undefined && f.type !== null && Number(f.type) > 0) {
    parts.push(sql`il.type = ${Number(f.type)}`)
  }
  if (f.startDate) parts.push(sql`il.create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`il.create_time <= ${toTs(f.endDate)}::timestamptz`)
  return parts
}

function boxCoinWhere(f: TradeFilter): SQL[] {
  const parts = coinBaseWhere(f)
  if (f.type !== '' && f.type !== undefined && f.type !== null && Number(f.type) > 0) {
    parts.push(sql`bcl.type = ${Number(f.type)}`)
  }
  if (f.startDate) parts.push(sql`bcl.create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`bcl.create_time <= ${toTs(f.endDate)}::timestamptz`)
  return parts
}

function gameCoinWhere(f: TradeFilter): SQL[] {
  const parts = coinBaseWhere(f)
  if (f.type !== '' && f.type !== undefined && f.type !== null && Number(f.type) > 0) {
    parts.push(sql`gcl.type = ${Number(f.type)}`)
  }
  if (f.startDate) parts.push(sql`gcl.create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`gcl.create_time <= ${toTs(f.endDate)}::timestamptz`)
  return parts
}

export type CoinTradeSummary = {
  sum_add_integral: number
  sum_sub_integral: number
  sum_integral: number
}

export async function tradeStatistics(f: TradeFilter): Promise<CoinTradeSummary> {
  const where = andWhere(integralWhere(f))
  const rows = await db.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN il.type = ${TYPE_ADD} THEN il.num ELSE 0 END), 0) AS sum_add_integral,
      COALESCE(SUM(CASE WHEN il.type = ${TYPE_SUB} THEN il.num ELSE 0 END), 0) AS sum_sub_integral
    FROM mh_integral_log AS il
    LEFT JOIN mh_user AS u ON il.uid = u.uid
    WHERE ${where}
  `)
  const r = (rows.rows[0] ?? {}) as Record<string, unknown>
  const add = num(r.sum_add_integral)
  const sub = num(r.sum_sub_integral)
  return {
    sum_add_integral: add,
    sum_sub_integral: sub,
    sum_integral: Math.round((add - sub) * 100) / 100,
  }
}

export async function boxCoinTradeStatistics(f: TradeFilter): Promise<CoinTradeSummary> {
  const where = andWhere(boxCoinWhere(f))
  const rows = await db.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN bcl.type = ${TYPE_ADD} THEN bcl.num ELSE 0 END), 0) AS sum_add_integral,
      COALESCE(SUM(CASE WHEN bcl.type = ${TYPE_SUB} THEN bcl.num ELSE 0 END), 0) AS sum_sub_integral
    FROM mh_box_coin_log AS bcl
    LEFT JOIN mh_user AS u ON bcl.uid = u.uid
    WHERE ${where}
  `)
  const r = (rows.rows[0] ?? {}) as Record<string, unknown>
  const add = num(r.sum_add_integral)
  const sub = num(r.sum_sub_integral)
  return {
    sum_add_integral: add,
    sum_sub_integral: sub,
    sum_integral: Math.round((add - sub) * 100) / 100,
  }
}

export async function gameCoinTradeStatistics(f: TradeFilter): Promise<CoinTradeSummary> {
  const where = andWhere(gameCoinWhere(f))
  const rows = await db.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN gcl.type = ${TYPE_ADD} THEN gcl.num ELSE 0 END), 0) AS sum_add_integral,
      COALESCE(SUM(CASE WHEN gcl.type = ${TYPE_SUB} THEN gcl.num ELSE 0 END), 0) AS sum_sub_integral
    FROM mh_game_coin_log AS gcl
    LEFT JOIN mh_user AS u ON gcl.uid = u.uid
    WHERE ${where}
  `)
  const r = (rows.rows[0] ?? {}) as Record<string, unknown>
  const add = num(r.sum_add_integral)
  const sub = num(r.sum_sub_integral)
  return {
    sum_add_integral: add,
    sum_sub_integral: sub,
    sum_integral: Math.round((add - sub) * 100) / 100,
  }
}

export type CoinTradeRow = {
  code: string
  nickname: string
  phone: string
  before: number
  num: number
  after: number
  type: number
  remark: string
  introduce: string
  create_time: string
}

export async function tradeStatisticsList(page: number, limit: number, f: TradeFilter) {
  const where = andWhere(integralWhere(f))
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_integral_log AS il
    LEFT JOIN mh_user AS u ON il.uid = u.uid
    WHERE ${where}
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      u.code, u.nickname, u.phone,
      il.before, il.num, il.after, il.type, il.remark, il.introduce, il.create_time
    FROM mh_integral_log AS il
    LEFT JOIN mh_user AS u ON il.uid = u.uid
    WHERE ${where}
    ORDER BY il.create_time DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list: CoinTradeRow[] = (listRows.rows as Array<Record<string, unknown>>).map(mapCoinRow)
  return { total, page, limit, list }
}

export async function boxCoinTradeStatisticsList(page: number, limit: number, f: TradeFilter) {
  const where = andWhere(boxCoinWhere(f))
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_box_coin_log AS bcl
    LEFT JOIN mh_user AS u ON bcl.uid = u.uid
    WHERE ${where}
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      u.code, u.nickname, u.phone,
      bcl.before, bcl.num, bcl.after, bcl.type, bcl.remark, bcl.introduce, bcl.create_time
    FROM mh_box_coin_log AS bcl
    LEFT JOIN mh_user AS u ON bcl.uid = u.uid
    WHERE ${where}
    ORDER BY bcl.create_time DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list: CoinTradeRow[] = (listRows.rows as Array<Record<string, unknown>>).map(mapCoinRow)
  return { total, page, limit, list }
}

export async function gameCoinTradeStatisticsList(page: number, limit: number, f: TradeFilter) {
  const where = andWhere(gameCoinWhere(f))
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_game_coin_log AS gcl
    LEFT JOIN mh_user AS u ON gcl.uid = u.uid
    WHERE ${where}
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      u.code, u.nickname, u.phone,
      gcl.before, gcl.num, gcl.after, gcl.type, gcl.remark, gcl.introduce, gcl.create_time
    FROM mh_game_coin_log AS gcl
    LEFT JOIN mh_user AS u ON gcl.uid = u.uid
    WHERE ${where}
    ORDER BY gcl.game_coin_log_id DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list: CoinTradeRow[] = (listRows.rows as Array<Record<string, unknown>>).map(mapCoinRow)
  return { total, page, limit, list }
}

function mapCoinRow(v: Record<string, unknown>): CoinTradeRow {
  return {
    code: String(v.code ?? ''),
    nickname: String(v.nickname ?? ''),
    phone: String(v.phone ?? ''),
    before: num(v.before),
    num: num(v.num),
    after: num(v.after),
    type: num(v.type),
    remark: String(v.remark ?? ''),
    introduce: String(v.introduce ?? ''),
    create_time: formatTs(v.create_time),
  }
}

function cashExtraWhere(f: TradeFilter): SQL[] {
  const parts: SQL[] = []
  if (f.orderNo) parts.push(sql`o.order_no = ${f.orderNo}`)
  if (f.tradeNo) parts.push(sql`o.trade_no = ${f.tradeNo}`)
  if (f.code) parts.push(sql`u.code = ${f.code}`)
  if (f.userIdentity !== '' && f.userIdentity !== undefined && f.userIdentity !== null && Number(f.userIdentity) >= 0) {
    parts.push(sql`u.user_identity = ${Number(f.userIdentity)}`)
  }
  if (f.startDate) parts.push(sql`o.pay_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`o.pay_time <= ${toTs(f.endDate)}::timestamptz`)
  return parts
}

function cashUnionSql(f: TradeFilter, shippingSourceId: number, rechargeSourceId: number) {
  const extra = cashExtraWhere(f)
  const extraSql = extra.length > 0 ? sql` AND ${sql.join(extra, sql` AND `)}` : sql``

  return sql`
    (
      SELECT u.code, u.nickname, u.phone, o.order_no, o.trade_no, o.source_id, o.price, o.pay_time, o.create_time
      FROM mh_order AS o
      LEFT JOIN mh_user AS u ON o.uid = u.uid
      WHERE o.is_pay = 1 AND o.price > 0
      ${extraSql}
    )
    UNION ALL
    (
      SELECT u.code, u.nickname, u.phone, o.order_no, o.trade_no, ${shippingSourceId}::int AS source_id, o.price, o.pay_time, o.create_time
      FROM mh_shipping_order AS o
      LEFT JOIN mh_user AS u ON o.uid = u.uid
      WHERE o.is_pay = 1 AND o.price > 0
      ${extraSql}
    )
    UNION ALL
    (
      SELECT u.code, u.nickname, u.phone, o.order_no, o.trade_no, ${rechargeSourceId}::int AS source_id, o.price, o.pay_time, o.create_time
      FROM mh_user_recharge_order AS o
      LEFT JOIN mh_user AS u ON o.uid = u.uid
      WHERE o.is_pay = 1 AND o.price > 0
      ${extraSql}
    )
  `
}

// 汇总：邮费/充值假 source_id 为 7/8（旧 quirks）
export async function cashTradeStatistics(f: TradeFilter) {
  const union = cashUnionSql(f, 7, 8)
  const rows = await db.execute(sql`
    SELECT COALESCE(SUM(price), 0) AS sum_price
    FROM (${union}) t
  `)
  return { sum_price: num((rows.rows[0] as { sum_price?: number } | undefined)?.sum_price) }
}

export type CashTradeRow = {
  code: string
  nickname: string
  phone: string
  order_no: string
  trade_no: string
  source_id: number
  price: number
  pay_time: string
  create_time: string
  introduce?: string
}

// 列表：邮费 30 / 充值 100
export async function cashTradeStatisticsList(page: number, limit: number, f: TradeFilter) {
  const union = cashUnionSql(f, 30, 100)
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM (${union}) t
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT * FROM (${union}) t
    ORDER BY pay_time DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list: CashTradeRow[] = (listRows.rows as Array<Record<string, unknown>>).map(v => ({
    code: String(v.code ?? ''),
    nickname: String(v.nickname ?? ''),
    phone: String(v.phone ?? ''),
    order_no: String(v.order_no ?? ''),
    trade_no: String(v.trade_no ?? ''),
    source_id: num(v.source_id),
    price: num(v.price),
    pay_time: formatTs(v.pay_time),
    create_time: formatTs(v.create_time),
  }))

  return handleCashData({ total, page, limit, list })
}

function handleCashData(data: { total: number, page: number, limit: number, list: CashTradeRow[] }) {
  data.list = data.list.map(item => ({
    ...item,
    introduce: getOrderSourceBySid(item.source_id),
  }))
  return data
}

async function buildCoinTradeExcel(
  sheetName: string,
  summary: CoinTradeSummary,
  list: CoinTradeRow[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(sheetName)
  ws.columns = [
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 },
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 30 }, { width: 15 },
  ]

  const h1 = ws.addRow(['', '', '', '', '', '', '总增加金额', '总减少金额', '总金额'])
  h1.font = { bold: true }
  h1.alignment = { vertical: 'middle', horizontal: 'center' }

  ws.addRow([
    '', '', '', '', '', '',
    symbolsFenToYuan(summary.sum_add_integral),
    symbolsFenToYuan(summary.sum_sub_integral),
    symbolsFenToYuan(summary.sum_integral),
  ]).alignment = { vertical: 'middle', horizontal: 'center' }

  const h2 = ws.addRow(['用户code', '昵称', '手机号', '变更前金额', '变更金额', '变更后金额', '变更类型', '描述', '变更时间'])
  h2.font = { bold: true }
  h2.alignment = { vertical: 'middle', horizontal: 'center' }

  for (const value of list) {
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

export async function outTradeExcel(f: TradeFilter): Promise<Buffer> {
  const summary = await tradeStatistics(f)
  const { list } = await tradeStatisticsList(1, 100000, f)
  return buildCoinTradeExcel('平台币流水统计', summary, list)
}

export async function outBoxCoinTradeExcel(f: TradeFilter): Promise<Buffer> {
  const summary = await boxCoinTradeStatistics(f)
  const { list } = await boxCoinTradeStatisticsList(1, 100000, f)
  return buildCoinTradeExcel('盲盒币流水统计', summary, list)
}

export async function outGameCoinTradeExcel(f: TradeFilter): Promise<Buffer> {
  const summary = await gameCoinTradeStatistics(f)
  const { list } = await gameCoinTradeStatisticsList(1, 100000, f)
  return buildCoinTradeExcel('游戏币流水统计', summary, list)
}

export async function outCashTradeExcel(f: TradeFilter): Promise<Buffer> {
  const summary = await cashTradeStatistics(f)
  const { list } = await cashTradeStatisticsList(1, 100000, f)

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('现金流水统计')
  ws.columns = [
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 },
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 },
  ]

  const h1 = ws.addRow(['', '', '', '', '', '', '', '总金额'])
  h1.font = { bold: true }
  h1.alignment = { vertical: 'middle', horizontal: 'center' }

  ws.addRow(['', '', '', '', '', '', '', fenToYuan(summary.sum_price)])
    .alignment = { vertical: 'middle', horizontal: 'center' }

  const h2 = ws.addRow(['用户code', '昵称', '手机号', '订单号', '交易单号', '金额', '订单来源', '变更时间'])
  h2.font = { bold: true }
  h2.alignment = { vertical: 'middle', horizontal: 'center' }

  for (const value of list) {
    const row = ws.addRow([
      value.code,
      value.nickname,
      value.phone,
      value.order_no,
      value.trade_no,
      fenToYuan(value.price),
      getOrderSourceBySid(value.source_id),
      value.create_time,
    ])
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function tradeExcelFilename(startDate: string, endDate: string): string {
  if (startDate && endDate) {
    const a = startDate.slice(0, 10).replace(/-/g, '')
    const b = endDate.slice(0, 10).replace(/-/g, '')
    return `${a}_${b}Trade.xlsx`
  }
  return `${getHongKongDateString().replace(/-/g, '')}Trade.xlsx`
}
