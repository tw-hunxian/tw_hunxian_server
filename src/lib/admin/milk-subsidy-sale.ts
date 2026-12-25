import { sql, type SQL } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { db } from '@/db'
import { COMMON_USER, STATUS_NORMAL } from '@/lib/admin/constants'
import { symbolsFenToYuan } from '@/lib/admin/pnl'
import { getHongKongDateString } from '@/lib/common/hong-kong-time'

const REWARD_TYPE_GOODS = 2
const COIN_TYPE_INTEGRAL = 1
const COIN_TYPE_BOX_COIN = 3

function num(v: unknown): number {
  return Number(v ?? 0)
}

function toEndTs(dateStr: string): string {
  const s = dateStr.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 23:59:59+08:00`
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) return `${s.replace('T', ' ')}+08:00`
  return s
}

function toStartTs(dateStr: string): string {
  const s = dateStr.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 00:00:00+08:00`
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) return `${s.replace('T', ' ')}+08:00`
  return s
}

export type MilkSubsidyFilter = {
  startDate: string
  endDate: string
  type?: number
  code?: string
  adminId?: number
  coinType: number
}

function milkWhereParts(f: MilkSubsidyFilter): { msr: SQL[], season: SQL[], com: SQL[] } {
  const msr: SQL[] = [
    sql`msr.status = ${STATUS_NORMAL}`,
    sql`u.user_identity = ${COMMON_USER}`,
  ]
  const season: SQL[] = [
    sql`u.user_identity = ${COMMON_USER}`,
    sql`sr.box_coin > 0`,
  ]
  const com: SQL[] = [sql`srrr.create_time > '1970-01-01'::timestamptz`]

  if (f.type) {
    msr.push(sql`msr.type = ${f.type}`)
  }
  if (f.code) {
    msr.push(sql`u.code = ${f.code}`)
    season.push(sql`u.code = ${f.code}`)
  }
  if (f.adminId) {
    msr.push(sql`msr.admin_id = ${f.adminId}`)
    season.push(sql`srrr.season_reward_receive_id = 0`) // 有 admin 时旧逻辑故意让赛季条件恒假
    com.push(sql`srrr.season_reward_receive_id = 0`)
  }
  if (f.startDate && f.endDate) {
    const start = toStartTs(f.startDate)
    const end = toEndTs(f.endDate) // 旧代码 endDate .= ' 23:59:59'
    msr.push(sql`msr.create_time >= ${start}::timestamptz`)
    msr.push(sql`msr.create_time <= ${end}::timestamptz`)
    season.push(sql`srrr.create_time >= ${start}::timestamptz`)
    season.push(sql`srrr.create_time <= ${end}::timestamptz`)
    com.push(sql`srrr.create_time >= ${start}::timestamptz`)
    com.push(sql`srrr.create_time <= ${end}::timestamptz`)
  }
  return { msr, season, com }
}

function andJoin(parts: SQL[]): SQL {
  return sql.join(parts, sql` AND `)
}

const AGG_SELECT = sql`
  COALESCE(SUM(CASE WHEN msr.type = 1 THEN msr.milk_subsidy_integral ELSE 0 END), 0) AS day_milk_subsidy_integral,
  COALESCE(SUM(CASE WHEN msr.type = 2 THEN msr.milk_subsidy_integral ELSE 0 END), 0) AS week_milk_subsidy_integral,
  COALESCE(SUM(CASE WHEN msr.type = 3 THEN msr.milk_subsidy_integral ELSE 0 END), 0) AS price_milk_subsidy_integral,
  COALESCE(SUM(CASE WHEN msr.type = 4 THEN msr.milk_subsidy_integral ELSE 0 END), 0) AS total_price_milk_subsidy_integral,
  COALESCE(SUM(msr.milk_subsidy_integral), 0) AS total_milk_subsidy_integral,
  COALESCE(SUM(CASE WHEN msr.type = 1 AND msr.reward_type = ${REWARD_TYPE_GOODS} THEN g.cost_price * msrrr.num ELSE 0 END), 0) AS day_subsidy_goods_price,
  COALESCE(SUM(CASE WHEN msr.type = 1 AND msr.reward_type = 3 THEN msrrr.num ELSE 0 END), 0) AS day_subsidy_lottery_num,
  COALESCE(SUM(CASE WHEN msr.type = 2 AND msr.reward_type = ${REWARD_TYPE_GOODS} THEN g.cost_price * msrrr.num ELSE 0 END), 0) AS week_subsidy_goods_price,
  COALESCE(SUM(CASE WHEN msr.type = 2 AND msr.reward_type = 3 THEN msrrr.num ELSE 0 END), 0) AS week_subsidy_lottery_num
`

// 对齐 MilkSubsidyRecordModel::getMilkSubsidySale
export async function getMilkSubsidySale(f: MilkSubsidyFilter) {
  const { msr, season } = milkWhereParts(f)
  const rows = await db.execute(sql`
    SELECT ${AGG_SELECT}
    FROM mh_milk_subsidy_record AS msr
    LEFT JOIN mh_milk_subsidy_reward_receive_records AS msrrr
      ON msrrr.milk_subsidy_record_id = msr.milk_subsidy_record_id
    LEFT JOIN mh_user AS u ON u.uid = msr.uid
    LEFT JOIN mh_goods AS g
      ON msrrr.reward_value ~ '^[0-9]+$'
      AND g.goods_id = msrrr.reward_value::bigint
      AND msr.reward_type = ${REWARD_TYPE_GOODS}
    WHERE ${andJoin(msr)}
      AND msr.coin_type IN (0, ${f.coinType})
  `)
  const res = (rows.rows[0] ?? {}) as Record<string, unknown>

  const seasonRows = await db.execute(sql`
    SELECT COALESCE(SUM(sr.integral), 0)::bigint AS season_milk_subsidy_integral
    FROM mh_season_reward_receive_record AS srrr
    LEFT JOIN mh_season_reward AS sr ON srrr.season_reward_id = sr.season_reward_id
    LEFT JOIN mh_user AS u ON srrr.uid = u.uid
    WHERE ${andJoin(season)}
  `)
  const seasonRow =  (seasonRows.rows[0])  as { season_milk_subsidy_integral?: number } | undefined

  return {
    day_milk_subsidy_integral: num(res.day_milk_subsidy_integral),
    week_milk_subsidy_integral: num(res.week_milk_subsidy_integral),
    price_milk_subsidy_integral: num(res.price_milk_subsidy_integral),
    total_price_milk_subsidy_integral: num(res.total_price_milk_subsidy_integral),
    total_milk_subsidy_integral: num(res.total_milk_subsidy_integral),
    day_subsidy_goods_price: num(res.day_subsidy_goods_price),
    day_subsidy_lottery_num: num(res.day_subsidy_lottery_num),
    week_subsidy_goods_price: num(res.week_subsidy_goods_price),
    week_subsidy_lottery_num: num(res.week_subsidy_lottery_num),
    season_milk_subsidy_integral: num(seasonRow?.season_milk_subsidy_integral),
  }
}

type MilkRow = {
  code: string
  uid: number
  phone: string
  nickname: string
  adminname: string
  day_milk_subsidy_integral: number
  week_milk_subsidy_integral: number
  price_milk_subsidy_integral: number
  total_price_milk_subsidy_integral: number
  total_milk_subsidy_integral: number
  day_subsidy_goods_price: number
  day_subsidy_lottery_num: number
  week_subsidy_goods_price: number
  week_subsidy_lottery_num: number
  coin_type: number
  season_milk_subsidy_integral: number
}

async function dataHandle(list: MilkRow[], comWhere: SQL[]): Promise<MilkRow[]> {
  for (let i = 0; i < list.length; i++) {
    const seasonRows = await db.execute(sql`
      SELECT COALESCE(SUM(sr.integral), 0)::bigint AS season_milk_subsidy_integral
      FROM mh_season_reward_receive_record AS srrr
      LEFT JOIN mh_season_reward AS sr ON srrr.season_reward_id = sr.season_reward_id
      WHERE srrr.uid = ${list[i].uid}
        AND ${andJoin(comWhere)}
    `)
    const seasonVal = num(( (seasonRows.rows[0])  as { season_milk_subsidy_integral?: number } | undefined)?.season_milk_subsidy_integral)
    list[i].season_milk_subsidy_integral = seasonVal
    list[i].total_milk_subsidy_integral += seasonVal
  }
  return list
}

function mapMilkRow(r: Record<string, unknown>, coinType: number): MilkRow {
  return {
    code: String(r.code ?? ''),
    uid: num(r.uid),
    phone: String(r.phone ?? ''),
    nickname: String(r.nickname ?? ''),
    adminname: String(r.adminname ?? ''),
    day_milk_subsidy_integral: num(r.day_milk_subsidy_integral),
    week_milk_subsidy_integral: num(r.week_milk_subsidy_integral),
    price_milk_subsidy_integral: num(r.price_milk_subsidy_integral),
    total_price_milk_subsidy_integral: num(r.total_price_milk_subsidy_integral),
    total_milk_subsidy_integral: num(r.total_milk_subsidy_integral),
    day_subsidy_goods_price: num(r.day_subsidy_goods_price),
    day_subsidy_lottery_num: num(r.day_subsidy_lottery_num),
    week_subsidy_goods_price: num(r.week_subsidy_goods_price),
    week_subsidy_lottery_num: num(r.week_subsidy_lottery_num),
    coin_type: num(r.coin_type ?? coinType),
    season_milk_subsidy_integral: num(r.season_milk_subsidy_integral),
  }
}

// 对齐 MilkSubsidyRecordModel::getMilkSubsidySaleList（含赛季补页合并 quirks）
export async function getMilkSubsidySaleList(page: number, limit: number, f: MilkSubsidyFilter) {
  const { msr, season, com } = milkWhereParts(f)
  const offset = (page - 1) * limit

  const allRows = await db.execute(sql`
    SELECT u.code, u.uid, u.phone, u.nickname, MAX(ma.nickname) AS adminname,
           ${AGG_SELECT},
           ${f.coinType} AS coin_type,
           MAX(msr.milk_subsidy_record_id) AS max_id
    FROM mh_milk_subsidy_record AS msr
    LEFT JOIN mh_user AS u ON u.uid = msr.uid
    LEFT JOIN mh_admin AS ma ON ma.admin_id = msr.admin_id
    LEFT JOIN mh_milk_subsidy_reward_receive_records AS msrrr
      ON msrrr.milk_subsidy_record_id = msr.milk_subsidy_record_id
    LEFT JOIN mh_goods AS g
      ON msrrr.reward_value ~ '^[0-9]+$'
      AND g.goods_id = msrrr.reward_value::bigint
      AND msr.reward_type = ${REWARD_TYPE_GOODS}
    WHERE ${andJoin(msr)}
      AND msr.coin_type IN (0, ${f.coinType})
    GROUP BY msr.uid, u.code, u.uid, u.phone, u.nickname
    ORDER BY max_id DESC
  `)
  // 对齐旧 count($db->get()) 再 skip/take
  const grouped = (allRows.rows as Array<Record<string, unknown>>)
    .map(r => mapMilkRow(r, f.coinType))
  const totalMilk = grouped.length
  let list = grouped.slice(offset, offset + limit)

  const uidRows = await db.execute(sql`
    SELECT msr.uid
    FROM mh_milk_subsidy_record AS msr
    LEFT JOIN mh_user AS u ON u.uid = msr.uid
    WHERE ${andJoin(msr)}
    GROUP BY msr.uid
  `)
  const uids = (uidRows.rows as Array<{ uid: number }>).map(r => num(r.uid))
  const uidListSql = uids.length > 0
    ? sql.join(uids.map(id => sql`${id}`), sql`, `)
    : sql`NULL`

  if (list.length > 0 && list.length === limit) {
    list = await dataHandle(list, com)
  }
  else {
    let isFirst = false
    if ((list.length > 0 && list.length < limit) || totalMilk === (page - 1) * limit) {
      isFirst = true
    }
    list = await dataHandle(list, com)
    const pages = page - Math.floor(totalMilk / limit)
    const take = isFirst ? (limit - (totalMilk % limit)) : limit
    const skip = isFirst ? 0 : (limit - (totalMilk % limit) + (pages - 2) * limit)

    const seasonListRows = await db.execute(sql`
      SELECT u.code, u.uid, u.phone, u.nickname,
             COALESCE(SUM(sr.integral), 0) AS season_milk_subsidy_integral,
             COALESCE(SUM(sr.integral), 0) AS total_milk_subsidy_integral,
             CASE WHEN MAX(sr.box_coin) > 0 THEN 1 ELSE 0 END AS coin_type,
             '' AS adminname,
             0 AS day_milk_subsidy_integral,
             0 AS week_milk_subsidy_integral,
             0 AS price_milk_subsidy_integral,
             0 AS total_price_milk_subsidy_integral,
             0 AS day_subsidy_goods_price,
             0 AS day_subsidy_lottery_num,
             0 AS week_subsidy_goods_price,
             0 AS week_subsidy_lottery_num
      FROM mh_season_reward_receive_record AS srrr
      LEFT JOIN mh_season_reward AS sr ON srrr.season_reward_id = sr.season_reward_id
      LEFT JOIN mh_user AS u ON srrr.uid = u.uid
      WHERE ${andJoin(season)}
        AND (${uids.length === 0 ? sql`TRUE` : sql`srrr.uid NOT IN (${uidListSql})`})
      GROUP BY srrr.uid, u.code, u.uid, u.phone, u.nickname, (CASE WHEN sr.box_coin > 0 THEN 1 ELSE 0 END)
      ORDER BY MAX(srrr.season_reward_receive_id) DESC
      OFFSET ${Math.max(0, Math.floor(skip))} LIMIT ${Math.max(0, Math.floor(take))}
    `)
    const seasonList = (seasonListRows.rows as Array<Record<string, unknown>>)
      .map(r => mapMilkRow(r, f.coinType))
    list = list.concat(seasonList)
  }

  const seasonExtraCount = await db.execute(sql`
    SELECT COUNT(*)::int AS c FROM (
      SELECT srrr.uid
      FROM mh_season_reward_receive_record AS srrr
      LEFT JOIN mh_season_reward AS sr ON srrr.season_reward_id = sr.season_reward_id
      LEFT JOIN mh_user AS u ON srrr.uid = u.uid
      WHERE ${andJoin(season)}
        AND (${uids.length === 0 ? sql`TRUE` : sql`srrr.uid NOT IN (${uidListSql})`})
      GROUP BY srrr.uid
    ) t
  `)
  const extra = num(( (seasonExtraCount.rows[0])  as { c?: number } | undefined)?.c)
  const total = totalMilk + extra

  return { total, page, limit, list }
}

export async function buildMilkSubsidyExcel(f: MilkSubsidyFilter): Promise<Buffer> {
  const listTotal = await getMilkSubsidySale(f)
  const { list } = await getMilkSubsidySaleList(1, 100000, f)

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('奶补统计')
  ws.columns = Array.from({ length: 14 }, () => ({ width: 15 }))

  const header1 = ws.addRow([
    ' ', ' ', ' ', ' ',
    '日奶平台币', '日奶商品成本价', '日奶抽奖次数', '周奶平台币', '周奶商品成本价', '周奶抽奖次数',
    '商城奶', '流水奶', '赛季奶', '总奶',
  ])
  header1.font = { bold: true, size: 12 }
  header1.alignment = { vertical: 'middle', horizontal: 'center' }
  header1.height = 40

  ws.addRow([
    ' ', ' ', ' ', ' ',
    symbolsFenToYuan(listTotal.day_milk_subsidy_integral),
    symbolsFenToYuan(listTotal.day_subsidy_goods_price),
    listTotal.day_subsidy_lottery_num,
    symbolsFenToYuan(listTotal.week_milk_subsidy_integral),
    symbolsFenToYuan(listTotal.week_subsidy_goods_price),
    listTotal.week_subsidy_lottery_num,
    symbolsFenToYuan(listTotal.price_milk_subsidy_integral),
    symbolsFenToYuan(listTotal.total_price_milk_subsidy_integral),
    symbolsFenToYuan(listTotal.season_milk_subsidy_integral),
    symbolsFenToYuan(listTotal.total_milk_subsidy_integral),
  ])

  const header2 = ws.addRow([
    '用户code', '昵称', '手机号', '奶补货币类型',
    '日奶平台币', '日奶商品成本价', '日奶抽奖次数', '周奶平台币', '周奶商品成本价', '周奶抽奖次数',
    '商城奶', '流水奶', '赛季奶', '总奶',
  ])
  header2.font = { bold: true, size: 12 }
  header2.alignment = { vertical: 'middle', horizontal: 'center' }
  header2.height = 40

  for (const value of list) {
    const coinLabel = value.coin_type === COIN_TYPE_BOX_COIN
      ? '盲盒币'
      : value.coin_type === COIN_TYPE_INTEGRAL
        ? '平台币'
        : ' '
    ws.addRow([
      value.code,
      value.nickname,
      value.phone,
      coinLabel,
      symbolsFenToYuan(value.day_milk_subsidy_integral),
      symbolsFenToYuan(value.day_subsidy_goods_price),
      value.day_subsidy_lottery_num,
      symbolsFenToYuan(value.week_milk_subsidy_integral),
      symbolsFenToYuan(value.week_subsidy_goods_price),
      value.week_subsidy_lottery_num,
      symbolsFenToYuan(value.price_milk_subsidy_integral),
      symbolsFenToYuan(value.total_price_milk_subsidy_integral),
      symbolsFenToYuan(listTotal.season_milk_subsidy_integral), // 对齐旧导出用汇总赛季值
      symbolsFenToYuan(value.total_milk_subsidy_integral),
    ])
  }

  try {
    ws.mergeCells('A1:C1')
    ws.mergeCells('A2:C2')
  }
  catch {
    // merge 失败不影响导出
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function milkSubsidyExcelFilename(startDate: string, endDate: string): string {
  if (startDate && endDate) {
    const a = startDate.slice(0, 10).replace(/-/g, '')
    const b = endDate.slice(0, 10).replace(/-/g, '')
    return `${a}_${b}Subsidy.xlsx`
  }
  return `${getHongKongDateString().replace(/-/g, '')}Subsidy.xlsx`
}
