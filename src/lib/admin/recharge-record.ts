import { sql, type SQL } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { db } from '@/db'
import { getHongKongDateString } from '@/lib/common/hong-kong-time'

function num(v: unknown): number {
  return Number(v ?? 0)
}

function fenToYuan(price: unknown): number {
  return Math.round((num(price) / 100) * 100) / 100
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

// 对齐 GlobalService::$donateFund
const DONATE_FUND: Record<string, string> = {
  '1': '024',
  '2': '919',
  '3': '111',
  '4': '7000',
  '5': '25885',
  '6': '9118595',
}

export type RechargeFilter = {
  code?: string
  startDate?: string
  endDate?: string
  isPay?: string | number
  payChannel?: string
  issueInvoice?: string | number
}

function buildRechargeWhere(f: RechargeFilter): SQL[] {
  const parts: SQL[] = []
  if (f.code) parts.push(sql`u.code = ${f.code}`)
  if (f.startDate) parts.push(sql`uro.pay_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`uro.pay_time <= ${toTs(f.endDate)}::timestamptz`)
  // 对齐旧 `$isPay >= 0`：传了 0/1 才筛；空串不筛（避免 PHP 空串怪异比较）
  if (f.isPay !== '' && f.isPay !== undefined && f.isPay !== null && Number(f.isPay) >= 0) {
    parts.push(sql`uro.is_pay = ${Number(f.isPay)}`)
  }
  if (f.payChannel) parts.push(sql`uro.order_no LIKE ${`${f.payChannel}%`}`)
  if (f.issueInvoice !== '' && f.issueInvoice !== undefined && f.issueInvoice !== null) {
    parts.push(sql`uro.issue_invoice = ${Number(f.issueInvoice)}`)
  }
  return parts
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

// 对齐 UserRechargeOrderModel::getSta
export async function getRechargerecordSta(f: RechargeFilter) {
  const where = andWhere(buildRechargeWhere(f))
  const rows = await db.execute(sql`
    SELECT COUNT(*)::int AS total, COALESCE(SUM(uro.price), 0)::bigint AS total_price
    FROM mh_user_recharge_order AS uro
    LEFT JOIN mh_user AS u ON u.uid = uro.uid
    WHERE ${where}
  `)
  const row =  (rows.rows[0])  as { total?: number, total_price?: number } | undefined
  return { total: num(row?.total), total_price: num(row?.total_price) }
}

// 对齐 UserRechargeOrderModel::getList
export async function getRechargerecordList(page: number, limit: number, f: RechargeFilter) {
  const where = andWhere(buildRechargeWhere(f))
  const offset = (page - 1) * limit
  const countRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_user_recharge_order AS uro
    LEFT JOIN mh_user AS u ON u.uid = uro.uid
    WHERE ${where}
  `)
  const total = num(( (countRows.rows[0])  as { total?: number } | undefined)?.total)
  const listRows = await db.execute(sql`
    SELECT uro.order_no, uro.price, uro.is_pay, uro.pay_time AS create_time,
           u.nickname, u.code, uro.issue_invoice, uro.user_recharge_order_id AS order_id
    FROM mh_user_recharge_order AS uro
    LEFT JOIN mh_user AS u ON u.uid = uro.uid
    WHERE ${where}
    ORDER BY uro.user_recharge_order_id DESC
    OFFSET ${offset} LIMIT ${limit}
  `)
  const raw = listRows.rows as Array<Record<string, unknown>>
  const list = raw.map(r => ({
    order_no: r.order_no ?? '',
    price: num(r.price),
    is_pay: num(r.is_pay),
    create_time: formatTs(r.create_time),
    nickname: r.nickname ?? '',
    code: r.code ?? '',
    issue_invoice: num(r.issue_invoice),
    order_id: num(r.order_id),
  }))
  return { total, page, limit, list }
}

function buildSoulWhere(f: RechargeFilter): SQL[] {
  const parts: SQL[] = []
  if (f.code) parts.push(sql`u.code = ${f.code}`)
  if (f.startDate) parts.push(sql`so.create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`so.create_time <= ${toTs(f.endDate)}::timestamptz`)
  if (f.isPay !== '' && f.isPay !== undefined && f.isPay !== null) {
    parts.push(sql`so.is_pay = ${Number(f.isPay)}`)
  }
  return parts
}

// 对齐 SoulOrderModel::getSta（货币=魂币）
export async function getSoulOrderSta(f: RechargeFilter) {
  const where = andWhere(buildSoulWhere(f))
  const rows = await db.execute(sql`
    SELECT COUNT(*)::int AS total, COALESCE(SUM(so.price), 0)::bigint AS total_price
    FROM mh_soul_order AS so
    LEFT JOIN mh_user AS u ON u.uid = so.uid
    WHERE ${where}
  `)
  const row =  (rows.rows[0])  as { total?: number, total_price?: number } | undefined
  return { total: num(row?.total), total_price: num(row?.total_price) }
}

// 对齐 SoulOrderModel::getList
export async function getSoulOrderList(page: number, limit: number, f: RechargeFilter) {
  const where = andWhere(buildSoulWhere(f))
  const offset = (page - 1) * limit
  const countRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_soul_order AS so
    LEFT JOIN mh_user AS u ON u.uid = so.uid
    WHERE ${where}
  `)
  const total = num(( (countRows.rows[0])  as { total?: number } | undefined)?.total)
  const listRows = await db.execute(sql`
    SELECT so.order_no, so.price, so.is_pay, so.create_time, u.nickname, u.code,
           so.soul_order_id AS order_id
    FROM mh_soul_order AS so
    LEFT JOIN mh_user AS u ON u.uid = so.uid
    WHERE ${where}
    ORDER BY so.soul_order_id DESC
    OFFSET ${offset} LIMIT ${limit}
  `)
  const raw = listRows.rows as Array<Record<string, unknown>>
  const list = raw.map(r => ({
    order_no: r.order_no ?? '',
    price: num(r.price),
    is_pay: num(r.is_pay),
    create_time: formatTs(r.create_time),
    nickname: r.nickname ?? '',
    code: r.code ?? '',
    issue_invoice: 0,
    order_id: num(r.order_id),
  }))
  return { total, page, limit, list }
}

function invoiceTypeText(t: number): string {
  if (t === 1) return '邮箱'
  if (t === 2) return '手机条码'
  if (t === 3) return '捐赠'
  return '未知'
}

// 对齐 UserRechargeOrderService::outRechargeOrderExcel
export async function buildRechargeOrderExcel(f: RechargeFilter): Promise<Buffer> {
  const where = andWhere(buildRechargeWhere(f))
  const listRows = await db.execute(sql`
    SELECT u.code, u.nickname, u.phone, o.order_no, o.trade_no, o.price, o.pay_time,
           o.invoice_type, o.invoice_value
    FROM mh_user_recharge_order AS o
    LEFT JOIN mh_user AS u ON o.uid = u.uid
    WHERE ${where}
    ORDER BY o.create_time DESC
    LIMIT 10000
  `)
  const raw = listRows.rows as Array<Record<string, unknown>>

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('充值记录列表')
  ws.columns = [
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 25 },
    { width: 25 }, { width: 12 }, { width: 20 }, { width: 12 }, { width: 15 },
  ]
  const header = ws.addRow(['用户编号', '用户昵称', '手机号', '订单号', '交易号', '充值金额', '支付时间', '发票类型', '发票信息'])
  header.font = { bold: true }
  header.alignment = { vertical: 'middle', horizontal: 'center' }

  for (const item of raw) {
    let invoiceValue = String(item.invoice_value ?? '')
    const invoiceType = num(item.invoice_type)
    if (invoiceType === 3 && invoiceValue && DONATE_FUND[invoiceValue]) {
      invoiceValue = DONATE_FUND[invoiceValue]
    }
    const row = ws.addRow([
      item.code ?? '',
      item.nickname ?? '',
      item.phone ?? '',
      ` ${item.order_no ?? ''}`,
      ` ${item.trade_no ?? ''}`,
      fenToYuan(item.price),
      formatTs(item.pay_time),
      invoiceTypeText(invoiceType),
      invoiceValue,
    ])
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function rechargeExcelFilename(startDate?: string, endDate?: string): string {
  if (startDate && endDate) {
    const a = startDate.slice(0, 10).replace(/-/g, '')
    const b = endDate.slice(0, 10).replace(/-/g, '')
    return `${a}_${b}_RechargeOrder.xlsx`
  }
  return `${getHongKongDateString().replace(/-/g, '')}_RechargeOrder.xlsx`
}
