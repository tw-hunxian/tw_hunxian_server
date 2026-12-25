import { sql, type SQL } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { db } from '@/db'
import { COMMON_USER, STATUS_NORMAL } from '@/lib/admin/constants'
import { symbolsFenToYuan } from '@/lib/admin/pnl'

function num(v: unknown): number {
  return Number(v ?? 0)
}

function isHxyf(): boolean {
  return process.env.APP_NAME === 'hxyf' || process.env.PLATFORM_KEY === 'hxyf'
}

function toStartTs(dateStr: string): string {
  const s = dateStr.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 00:00:00+08:00`
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) return `${s.replace('T', ' ')}+08:00`
  return s
}

function toEndTs(dateStr: string): string {
  const s = dateStr.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 23:59:59+08:00`
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) return `${s.replace('T', ' ')}+08:00`
  return s
}

const SORT_FIELDS = new Set([
  'mall_sum_price',
  'cash_sum_price',
  'total_price',
  'total_profit',
  'recharge_integral',
  'sum_integral',
])

// 汇总/列表共用的 SUM 表达式（对齐 DailyStatisticsModel）
const AGG_SELECT = sql`
  COALESCE(SUM(ds.recharge_sum_integral), 0) AS recharge_sum_integral,
  COALESCE(SUM(ds.recharge_integral), 0) AS recharge_integral,
  COALESCE(SUM(ds.mall_sum_price), 0) AS mall_sum_price,
  COALESCE(SUM(ds.mall_sum_integral), 0) AS mall_sum_integral,
  COALESCE(SUM(ds.sum_integral), 0) AS sum_integral,
  COALESCE(SUM(ds.sum_box_coin), 0) AS sum_box_coin,
  COALESCE(SUM(ds.sum_game_coin), 0) AS sum_game_coin,
  COALESCE(SUM(ds.rocket_cashout_amount), 0) AS rocket_cashout_amount,
  COALESCE(SUM(ds.game_coin_goods_price), 0) AS game_coin_goods_price,
  COALESCE(SUM(ds.sum_cash), 0) AS cash_sum_price,
  COALESCE(SUM(ds.total_price), 0) AS total_price,
  COALESCE((
    SUM(ds.sum_recovery_price)
    - SUM(ds.activity_recovery_price)
    - SUM(ds.points_goods_recovery_price)
    - SUM(ds.monopoly_goods_recovery_price)
    - SUM(ds.game_coin_goods_price)
    - SUM(ds.sum_milk_subsidy_goods_price)
  ), 0) AS sum_recovery_price,
  COALESCE((
    SUM(ds.sum_bag_price)
    - SUM(ds.activity_cost_price)
    - SUM(ds.points_goods_cost_price)
    - SUM(ds.monopoly_goods_price)
  ), 0) AS sum_bag_price,
  COALESCE(SUM(ds.sum_box_price), 0) AS sum_box_price,
  COALESCE(SUM(ds.king_commission), 0) AS king_commission,
  COALESCE(SUM(ds.give_sum_integral), 0) AS give_sum_integral,
  COALESCE(SUM(ds.give_sum_box_coin), 0) AS give_sum_box_coin,
  COALESCE(SUM(ds.season_reward), 0) AS season_reward,
  COALESCE(SUM(ds.season_reward_box_coin), 0) AS season_reward_box_coin,
  COALESCE(SUM(ds.redpacket_sum_price), 0) AS redpacket_sum_price,
  COALESCE(SUM(ds.redpacket_sum_box_coin), 0) AS redpacket_sum_box_coin,
  COALESCE((SUM(ds.activity_cost_price) + SUM(ds.activity_recovery_price)), 0) AS activity_price,
  COALESCE((SUM(ds.points_goods_cost_price) + SUM(ds.points_goods_recovery_price)), 0) AS points_goods_price,
  COALESCE(SUM(ds.monopoly_goods_price) + SUM(ds.monopoly_goods_recovery_price), 0) AS monopoly_goods_price,
  COALESCE(SUM(ds.milk_subsidy), 0) AS milk_subsidy,
  COALESCE(SUM(ds.milk_subsidy_box_coin), 0) AS milk_subsidy_box_coin,
  COALESCE(SUM(ds.sum_market_price), 0) AS sum_market_price,
  COALESCE(SUM(ds.sum_pending_sale_price), 0) AS sum_pending_sale_price,
  COALESCE(SUM(ds.sum_market_commission), 0) AS sum_market_commission,
  COALESCE(SUM(ds.sum_pending_sale_commission), 0) AS sum_pending_sale_commission,
  COALESCE(SUM(ds.sum_milk_subsidy_goods_price), 0) AS sum_milk_subsidy_goods_price,
  COALESCE(SUM(ds.total_profit), 0) AS total_profit
`

function buildDsFilters(code: string, phone: string, startDate: string, endDate: string): SQL[] {
  const parts: SQL[] = [sql`u.user_identity = ${COMMON_USER}`]
  if (code) parts.push(sql`u.code = ${code}`)
  if (phone) parts.push(sql`u.phone = ${phone}`)
  if (startDate && endDate) {
    // 对齐 PHP：ds.date 字符串区间；endDate 常带 23:59:59
    parts.push(sql`ds.date >= ${startDate}`)
    parts.push(sql`ds.date <= ${endDate}`)
  }
  return parts
}

// 对齐 DailyStatisticsModel::getSale
export async function getSaleHistory(params: {
  code: string
  phone: string
  startDate: string
  endDate: string
}): Promise<{ list: Record<string, number>[] }> {
  const { code, phone, startDate, endDate } = params
  const dsWhere = sql.join(buildDsFilters(code, phone, startDate, endDate), sql` AND `)

  // 有 code/phone 时报销/消费强制空（对齐 rbs_id/consumption_id <= 0）
  const excludeRbsConsume = Boolean(code || phone)

  const agg = await db.execute(sql`
    SELECT ${AGG_SELECT}
    FROM mh_daily_statistics AS ds
    LEFT JOIN mh_user AS u ON ds.uid = u.uid
    WHERE ${dsWhere}
  `)
  const data = { ...((agg.rows[0] ?? {}) as Record<string, unknown>) } as Record<string, number>

  const muConds: SQL[] = [sql`user_identity = ${COMMON_USER}`]
  if (code) muConds.push(sql`code = ${code}`)
  if (phone) muConds.push(sql`phone = ${phone}`)
  if (startDate && endDate) {
    const startTs = toStartTs(startDate)
    const endTs = toEndTs(endDate)
    muConds.push(sql`create_time >= ${startTs}::timestamptz`)
    muConds.push(sql`create_time <= ${endTs}::timestamptz`)
  }
  const newCount = await db.execute(sql`
    SELECT COUNT(*)::int AS c FROM mh_user WHERE ${sql.join(muConds, sql` AND `)}
  `)
  data.new_count_user = num((newCount.rows[0] as { c?: unknown } | undefined)?.c)

  let reimbursement = 0
  if (!excludeRbsConsume) {
    const rbsConds: SQL[] = [sql`status = ${STATUS_NORMAL}`]
    if (startDate && endDate) {
      const startTs = toStartTs(startDate)
      const endTs = toEndTs(endDate)
      rbsConds.push(sql`input_time >= ${startTs}::timestamptz`)
      rbsConds.push(sql`input_time <= ${endTs}::timestamptz`)
    }
    const rbs = await db.execute(sql`
      SELECT COALESCE(SUM(price), 0) AS reimbursement
      FROM mh_reimbursement
      WHERE ${sql.join(rbsConds, sql` AND `)}
    `)
    reimbursement = num((rbs.rows[0] as { reimbursement?: unknown } | undefined)?.reimbursement)
  }
  data.reimbursement = reimbursement
  data.total_profit = num(data.total_profit) - reimbursement

  let consumption = 0
  if (!excludeRbsConsume) {
    const cConds: SQL[] = [sql`status = ${STATUS_NORMAL}`]
    if (startDate && endDate) {
      const startTs = toStartTs(startDate)
      const endTs = toEndTs(endDate)
      cConds.push(sql`create_time >= ${startTs}::timestamptz`)
      cConds.push(sql`create_time <= ${endTs}::timestamptz`)
    }
    const cSql = isHxyf()
      ? sql`
          SELECT COALESCE(SUM(price), 0) AS consumption
          FROM mh_consumption
          WHERE ${sql.join(cConds, sql` AND `)}
            AND consumption_id NOT IN (3, 4, 5)
        `
      : sql`
          SELECT COALESCE(SUM(price), 0) AS consumption
          FROM mh_consumption
          WHERE ${sql.join(cConds, sql` AND `)}
        `
    const cRows = await db.execute(cSql)
    consumption = num((cRows.rows[0] as { consumption?: unknown } | undefined)?.consumption)
  }
  data.consumption = consumption
  data.total_profit = num(data.total_profit) - consumption

  // 前端 MarketingDisplay 读 milk_subsidy_goods_price
  data.milk_subsidy_goods_price = num(data.sum_milk_subsidy_goods_price)

  return { list: [data] }
}

// 对齐 DailyStatisticsModel::getList（含 count($db->get()) 再分页）
export async function getSaleHistoryList(params: {
  page: number
  limit: number
  code: string
  phone: string
  startDate: string
  endDate: string
  sortField: string
  sortValue: string
}): Promise<{ total: number, page: number, limit: number, list: Record<string, unknown>[] }> {
  const { page, limit, code, phone, startDate, endDate, sortField, sortValue } = params
  const dsWhere = sql.join(buildDsFilters(code, phone, startDate, endDate), sql` AND `)

  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS c FROM (
      SELECT ds.uid
      FROM mh_daily_statistics AS ds
      LEFT JOIN mh_user AS u ON ds.uid = u.uid
      WHERE ${dsWhere}
      GROUP BY ds.uid
    ) t
  `)
  const total = num((countRes.rows[0] as { c?: unknown } | undefined)?.c)

  const orderCol = sortField && SORT_FIELDS.has(sortField) ? sortField : 'total_profit'
  const orderDir = sortValue === 'desc' ? sql`DESC` : sql`ASC`
  // 默认按 total_profit asc（与 PHP else 分支一致）
  const orderSql = sortField && sortValue
    ? sql`ORDER BY ${sql.raw(orderCol)} ${orderDir}`
    : sql`ORDER BY total_profit ASC`

  const offset = (page - 1) * limit
  const listRes = await db.execute(sql`
    SELECT
      u.uid,
      u.nickname,
      u.code,
      u.phone,
      ${AGG_SELECT}
    FROM mh_daily_statistics AS ds
    LEFT JOIN mh_user AS u ON ds.uid = u.uid
    WHERE ${dsWhere}
    GROUP BY ds.uid, u.uid, u.nickname, u.code, u.phone
    ${orderSql}
    OFFSET ${offset}
    LIMIT ${limit}
  `)

  const list = (listRes.rows as Record<string, unknown>[]).map((row) => ({
    ...row,
    milk_subsidy_goods_price: num(row.sum_milk_subsidy_goods_price),
  }))

  return { total, page, limit, list }
}

const HEADER1 = [
  ' ', ' ', '拉新', '水晶充值', '商城消费水晶', '水晶总流水', '盲盒币总流水', '火箭投入', '代售手续费', '总流水',
  '总分解', '火箭结算', '钻石商城流水', '总成本', '宝箱成本', '活动赠送币', '活动赠送盲盒币', '活动赠送品',
  '赛季赠送', '赛季赠送盲盒币', '红包流水', '红包盲盒币流水', '奶补', '盲盒币奶补', '报销', '总盈亏',
]

const HEADER2 = [
  '用户UID', '用户code', '用户昵称', '用户手机号', '水晶充值', '商城消费水晶', '水晶总流水', '盲盒币总流水',
  '火箭投入', '代售手续费', '总流水', '总分解', '火箭结算', '钻石商城流水', '总成本', '宝箱成本',
  '活动赠送币', '活动赠送盲盒币', '活动赠送品', '赛季赠送', '赛季赠送盲盒币', '红包流水', '红包盲盒币流水',
  '奶补', '盲盒币奶补', '总盈亏',
]

// 对齐 SaleService::outHistoryExcel（含用户行手续费误用汇总值的旧逻辑）
export async function buildHistoryExcel(params: {
  code: string
  phone: string
  startDate: string
  endDate: string
  sortField: string
  sortValue: string
}): Promise<Buffer> {
  const list = await getSaleHistoryList({
    page: 1,
    limit: 100000,
    code: params.code,
    phone: params.phone,
    startDate: params.startDate,
    endDate: params.endDate,
    sortField: params.sortField,
    sortValue: params.sortValue,
  })
  const listTotal = await getSaleHistory({
    code: params.code,
    phone: params.phone,
    startDate: params.startDate,
    endDate: params.endDate,
  })
  const total = listTotal.list[0]

  const summaryRow = [
    ' ',
    ' ',
    total.new_count_user,
    symbolsFenToYuan(total.recharge_integral),
    symbolsFenToYuan(total.mall_sum_integral),
    symbolsFenToYuan(total.sum_integral),
    symbolsFenToYuan(total.sum_box_coin),
    symbolsFenToYuan(total.sum_game_coin),
    symbolsFenToYuan(total.sum_pending_sale_commission),
    symbolsFenToYuan(total.total_price),
    symbolsFenToYuan(total.sum_recovery_price),
    symbolsFenToYuan(total.rocket_cashout_amount),
    symbolsFenToYuan(total.game_coin_goods_price),
    symbolsFenToYuan(total.sum_bag_price),
    symbolsFenToYuan(total.sum_box_price),
    symbolsFenToYuan(total.give_sum_integral),
    symbolsFenToYuan(total.give_sum_box_coin),
    symbolsFenToYuan(total.activity_price),
    symbolsFenToYuan(total.season_reward),
    symbolsFenToYuan(total.season_reward_box_coin),
    symbolsFenToYuan(total.redpacket_sum_price),
    symbolsFenToYuan(total.redpacket_sum_box_coin),
    symbolsFenToYuan(total.milk_subsidy),
    symbolsFenToYuan(total.milk_subsidy_box_coin),
    symbolsFenToYuan(total.reimbursement),
    symbolsFenToYuan(total.total_profit),
  ]

  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('统计')
  sheet.addRow(HEADER1)
  sheet.addRow(summaryRow)
  sheet.addRow(HEADER2)

  for (const value of list.list) {
    sheet.addRow([
      value.uid,
      value.code,
      value.nickname,
      value.phone,
      // 旧 Excel 用户行充值用 recharge_sum_integral
      symbolsFenToYuan(value.recharge_sum_integral),
      symbolsFenToYuan(value.mall_sum_integral),
      symbolsFenToYuan(value.sum_integral),
      symbolsFenToYuan(value.sum_box_coin),
      symbolsFenToYuan(value.sum_game_coin),
      // 旧 bug：用户行手续费取汇总
      symbolsFenToYuan(total.sum_pending_sale_commission),
      symbolsFenToYuan(value.total_price),
      symbolsFenToYuan(value.sum_recovery_price),
      symbolsFenToYuan(value.rocket_cashout_amount),
      symbolsFenToYuan(value.game_coin_goods_price),
      symbolsFenToYuan(value.sum_bag_price),
      symbolsFenToYuan(value.sum_box_price),
      symbolsFenToYuan(value.give_sum_integral),
      symbolsFenToYuan(value.give_sum_box_coin),
      symbolsFenToYuan(value.activity_price),
      symbolsFenToYuan(value.season_reward),
      symbolsFenToYuan(value.season_reward_box_coin),
      symbolsFenToYuan(value.redpacket_sum_price),
      symbolsFenToYuan(value.redpacket_sum_box_coin),
      symbolsFenToYuan(value.milk_subsidy),
      symbolsFenToYuan(value.milk_subsidy_box_coin),
      symbolsFenToYuan(value.total_profit),
    ])
  }

  const colWidths = Array.from({ length: 26 }, () => 15)
  colWidths.forEach((w, i) => {
    sheet.getColumn(i + 1).width = w
  })
  sheet.getRow(1).height = 40
  sheet.getRow(3).height = 40
  sheet.mergeCells('A1:C1')
  sheet.mergeCells('A2:C2')
  for (const rowIdx of [1, 3]) {
    const row = sheet.getRow(rowIdx)
    row.font = { size: 12, bold: true }
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await workbook.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function historyExcelFilename(startDate: string, endDate: string): string {
  const fmt = (d: string) => {
    const t = Date.parse(d.replace(/-/g, '/'))
    if (Number.isNaN(t)) return d.slice(0, 10).replace(/-/g, '')
    const dt = new Date(t)
    return `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')} `
  }
  if (startDate && endDate) {
    return `${fmt(startDate)}_${fmt(endDate)}HistoryOrder.xlsx`
  }
  const now = new Date()
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')} Order.xlsx`
}
