import { sql, type SQL } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { db } from '@/db'
import { getHongKongDateString } from '@/lib/common/hong-kong-time'

const IS_PAY_YES = 1
const IS_REFUND_NO = 0
const COMMON_USER = 0
const ACTION_STATUS_CLOUD_SEND = 2
const ACTION_STATUS_DEL = 30
const ACTION_STATUS_UPGRADE = 40
const SOURCE_POINTS_MALL = 20

const FROM_BOUNDLESS = 1
const FROM_LIMITED = 2
const FROM_DIY = 4
const FROM_BARRIER = 5
const FROM_CASING = 6
const FROM_GOLDENKEY = 7
const FROM_KING = 8
const FROM_TOUCH = 9

const SORT_FIELDS = new Set(['integral', 'price', 'total_price', 'profit'])
const SORT_VALUES = new Set(['asc', 'desc'])

function num(v: unknown): number {
  return Number(v ?? 0)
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

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

// 对齐 SaleService::getPlayTypeToSourceId
export function getPlayTypeToSourceId(playType: number): number {
  switch (playType) {
    case 1: return FROM_BOUNDLESS
    case 2: return FROM_LIMITED
    case 3: return FROM_DIY
    case 4: return FROM_BARRIER
    case 5: return FROM_CASING
    case 6: return FROM_GOLDENKEY
    case 7: return FROM_KING
    case 8: return FROM_TOUCH
    default: return FROM_BOUNDLESS
  }
}

export type BoxPlayFilter = {
  playType: number
  startDate: string
  endDate: string
  code?: string
}

function orderWhere(f: BoxPlayFilter, sourceId: number): SQL[] {
  const parts: SQL[] = [
    sql`o.is_pay = ${IS_PAY_YES}`,
    sql`o.is_refund = ${IS_REFUND_NO}`,
    sql`o.source_id = ${sourceId}`,
    sql`u.user_identity = ${COMMON_USER}`,
    sql`pb.action_status != ${ACTION_STATUS_DEL}`,
    sql`pb.action_status != ${ACTION_STATUS_UPGRADE}`,
    sql`pb.source_id != ${SOURCE_POINTS_MALL}`,
  ]
  if (f.startDate) parts.push(sql`o.create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`o.create_time <= ${toTs(f.endDate)}::timestamptz`)
  if (f.code) parts.push(sql`u.code = ${f.code}`)
  return parts
}

function diyOrderFilter(f: BoxPlayFilter): SQL {
  const parts: SQL[] = [sql`diy_order_id > 0`]
  if (f.startDate) parts.push(sql`create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`create_time <= ${toTs(f.endDate)}::timestamptz`)
  return sql`o.order_id IN (SELECT order_id FROM mh_diy_order WHERE ${andWhere(parts)})`
}

// 对齐旧 PHP $querywhere：仅时间 + 可选 code，列表行也不按 receive_uid 过滤（旧逻辑原样保留）
function kingCommissionWhere(f: BoxPlayFilter): SQL[] {
  const parts: SQL[] = []
  if (f.startDate) parts.push(sql`kc.create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`kc.create_time <= ${toTs(f.endDate)}::timestamptz`)
  if (f.code) parts.push(sql`u.code = ${f.code}`)
  return parts
}

async function sumKingCommission(f: BoxPlayFilter): Promise<number> {
  const parts = kingCommissionWhere(f)
  const where = andWhere(parts)
  const rows = await db.execute(sql`
    SELECT COALESCE(SUM(kc.integral), 0) AS total
    FROM mh_king_commission AS kc
    LEFT JOIN mh_user AS u ON u.uid = kc.receive_uid
    WHERE ${where}
  `)
  return num((rows.rows[0] as { total?: number } | undefined)?.total)
}

// 对齐 SaleService::boxPlayStatistics
export async function boxPlayStatistics(f: BoxPlayFilter) {
  const sourceId = getPlayTypeToSourceId(f.playType)
  const whereParts = orderWhere(f, sourceId)
  if (sourceId === FROM_DIY) whereParts.push(diyOrderFilter(f))
  const where = andWhere(whereParts)

  const rows = await db.execute(sql`
    SELECT
      COUNT(1)::int AS order_count,
      COALESCE(SUM(integral), 0) AS integral,
      COALESCE(SUM(price), 0) AS price,
      COALESCE(SUM(box_coin), 0) AS box_coin,
      COALESCE(SUM(price + integral + box_coin), 0) AS total_price,
      COALESCE(SUM(sum_cost_price), 0) AS sum_cost_price,
      COALESCE(SUM(sum_recovery_price), 0) AS sum_recovery_price
    FROM (
      SELECT
        o.order_id,
        o.price,
        o.integral,
        o.box_coin,
        COALESCE(SUM(CASE WHEN pb.action_status = ${ACTION_STATUS_CLOUD_SEND} THEN g.recovery_price ELSE 0 END), 0) AS sum_recovery_price,
        COALESCE(SUM(CASE WHEN pb.action_status != ${ACTION_STATUS_CLOUD_SEND} THEN g.cost_price ELSE 0 END), 0) AS sum_cost_price
      FROM mh_order AS o
      LEFT JOIN mh_user AS u ON o.uid = u.uid
      LEFT JOIN mh_prize_bag AS pb ON pb.order_id = o.order_id
      LEFT JOIN mh_goods AS g ON pb.goods_id = g.goods_id
      WHERE ${where}
      GROUP BY o.order_id, o.price, o.integral, o.box_coin
    ) ord
  `)

  const res = (rows.rows[0] ?? {}) as Record<string, unknown>
  const totalPrice = num(res.total_price)
  const sumCost = num(res.sum_cost_price)
  const sumRecovery = num(res.sum_recovery_price)

  let kingCommission = 0
  let profit: number
  if (sourceId === FROM_KING) {
    kingCommission = await sumKingCommission(f)
    profit = Math.round((totalPrice - sumCost - sumRecovery - kingCommission) * 100) / 100
  } else {
    profit = Math.round((totalPrice - sumCost - sumRecovery) * 100) / 100
  }

  return {
    order_count: num(res.order_count),
    integral: num(res.integral),
    price: num(res.price),
    box_coin: num(res.box_coin),
    total_price: totalPrice,
    total_cost_price: sumCost,
    total_recovery_price: sumRecovery,
    king_commission: kingCommission,
    profit,
  }
}

export type BoxPlayListRow = {
  uid: number
  nickname: string
  phone: string
  code: string
  order_count: number
  integral: number
  price: number
  box_coin: number
  total_price: number
  total_cost_price: number
  total_recovery_price: number
  profit: number
  commission?: number
}

// 对齐 SaleService::boxPlayStatisticsList
export async function boxPlayStatisticsList(
  page: number,
  limit: number,
  f: BoxPlayFilter,
  sortField: string,
  sortValue: string,
) {
  const sourceId = getPlayTypeToSourceId(f.playType)
  const whereParts = orderWhere(f, sourceId)
  if (sourceId === FROM_DIY) whereParts.push(diyOrderFilter(f))
  const where = andWhere(whereParts)
  const offset = (page - 1) * limit

  // 白名单字段，避免动态列名注入
  let orderBySql: SQL = sql`ORDER BY total_price DESC`
  if (sortField && sortValue && SORT_FIELDS.has(sortField) && SORT_VALUES.has(sortValue)) {
    const dir = sortValue === 'asc' ? sql`ASC` : sql`DESC`
    if (sortField === 'integral') orderBySql = sql`ORDER BY integral ${dir}`
    else if (sortField === 'price') orderBySql = sql`ORDER BY price ${dir}`
    else if (sortField === 'profit') orderBySql = sql`ORDER BY profit ${dir}`
    else orderBySql = sql`ORDER BY total_price ${dir}`
  }

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM (
      SELECT uid FROM (
        SELECT
          o.order_id,
          o.uid
        FROM mh_order AS o
        LEFT JOIN mh_user AS u ON o.uid = u.uid
        LEFT JOIN mh_prize_bag AS pb ON pb.order_id = o.order_id
        LEFT JOIN mh_goods AS g ON pb.goods_id = g.goods_id
        WHERE ${where}
        GROUP BY o.order_id, o.uid
      ) ord
      GROUP BY uid
    ) t
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      uid,
      MAX(nickname) AS nickname,
      MAX(phone) AS phone,
      MAX(code) AS code,
      COUNT(1)::int AS order_count,
      COALESCE(SUM(integral), 0) AS integral,
      COALESCE(SUM(price), 0) AS price,
      COALESCE(SUM(box_coin), 0) AS box_coin,
      COALESCE(SUM(price + integral + box_coin), 0) AS total_price,
      COALESCE(SUM(sum_cost_price), 0) AS total_cost_price,
      COALESCE(SUM(sum_recovery_price), 0) AS total_recovery_price,
      (COALESCE(SUM(price + integral + box_coin), 0) - COALESCE(SUM(sum_cost_price), 0) - COALESCE(SUM(sum_recovery_price), 0)) AS profit
    FROM (
      SELECT
        o.order_id,
        o.price,
        o.integral,
        o.box_coin,
        o.uid,
        u.nickname,
        u.phone,
        u.code,
        COALESCE(SUM(CASE WHEN pb.action_status = ${ACTION_STATUS_CLOUD_SEND} THEN g.recovery_price ELSE 0 END), 0) AS sum_recovery_price,
        COALESCE(SUM(CASE WHEN pb.action_status != ${ACTION_STATUS_CLOUD_SEND} THEN g.cost_price ELSE 0 END), 0) AS sum_cost_price
      FROM mh_order AS o
      LEFT JOIN mh_user AS u ON o.uid = u.uid
      LEFT JOIN mh_prize_bag AS pb ON pb.order_id = o.order_id
      LEFT JOIN mh_goods AS g ON pb.goods_id = g.goods_id
      WHERE ${where}
      GROUP BY o.order_id, o.price, o.integral, o.box_coin, o.uid, u.nickname, u.phone, u.code
    ) ord
    GROUP BY uid
    ${orderBySql}
    OFFSET ${offset} LIMIT ${limit}
  `)

  // 旧 PHP：列表每行都用同一份 $querywhere 汇总佣金（不按行 uid 过滤）
  const sharedKingCommission = sourceId === FROM_KING ? await sumKingCommission(f) : 0

  const list: BoxPlayListRow[] = []
  for (const value of listRows.rows as Array<Record<string, unknown>>) {
    const item: BoxPlayListRow = {
      uid: num(value.uid),
      nickname: String(value.nickname ?? ''),
      phone: String(value.phone ?? ''),
      code: String(value.code ?? ''),
      order_count: num(value.order_count),
      integral: num(value.integral),
      price: num(value.price),
      box_coin: num(value.box_coin),
      total_price: num(value.total_price),
      total_cost_price: num(value.total_cost_price),
      total_recovery_price: num(value.total_recovery_price),
      profit: num(value.profit),
    }
    if (sourceId === FROM_KING) {
      item.commission = sharedKingCommission
      item.profit = Math.round((item.profit - sharedKingCommission) * 100) / 100
    }
    list.push(item)
  }

  return { total, page, limit, list }
}

// 对齐 SaleService::outBoxPlayExcel
export async function outBoxPlayExcel(
  f: BoxPlayFilter,
  sortField: string,
  sortValue: string,
): Promise<Buffer> {
  const listTotal = await boxPlayStatistics(f)
  const { list } = await boxPlayStatisticsList(1, 100000, f, sortField, sortValue)

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('玩法统计')
  const widths = [15, 15, 15, 15, 15, 18, 18, 18, 18, 18]
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w })

  const h1 = ws.addRow(['', '', '', '平台币流水', '现金流水', '总流水', '分解', '成本', '佣金', '盈亏'])
  h1.font = { bold: true, size: 12 }
  h1.alignment = { vertical: 'middle', horizontal: 'center' }
  ws.mergeCells('A1:C1')
  h1.height = 40

  const summary = ws.addRow([
    '', '', '',
    symbolsFenToYuan(listTotal.integral),
    symbolsFenToYuan(listTotal.price),
    symbolsFenToYuan(listTotal.total_price),
    symbolsFenToYuan(listTotal.total_recovery_price),
    symbolsFenToYuan(listTotal.total_cost_price),
    symbolsFenToYuan(listTotal.king_commission ?? 0),
    symbolsFenToYuan(listTotal.profit),
  ])
  summary.alignment = { vertical: 'middle', horizontal: 'center' }
  ws.mergeCells('A2:C2')

  const h2 = ws.addRow(['用户code', '昵称', '手机号', '平台币流水', '现金流水', '总流水', '分解', '成本', '佣金', '盈亏'])
  h2.font = { bold: true, size: 12 }
  h2.alignment = { vertical: 'middle', horizontal: 'center' }
  h2.height = 40

  for (const value of list) {
    const row = ws.addRow([
      value.code,
      value.nickname,
      value.phone,
      symbolsFenToYuan(value.integral),
      symbolsFenToYuan(value.price),
      symbolsFenToYuan(value.total_price),
      symbolsFenToYuan(value.total_recovery_price),
      symbolsFenToYuan(value.total_cost_price),
      symbolsFenToYuan(value.commission ?? 0),
      symbolsFenToYuan(value.profit),
    ])
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function boxPlayExcelFilename(startDate: string, endDate: string): string {
  if (startDate && endDate) {
    const a = startDate.slice(0, 10).replace(/-/g, '')
    const b = endDate.slice(0, 10).replace(/-/g, '')
    return `${a}_${b}Play.xlsx`
  }
  return `${getHongKongDateString().replace(/-/g, '')}Play.xlsx`
}
