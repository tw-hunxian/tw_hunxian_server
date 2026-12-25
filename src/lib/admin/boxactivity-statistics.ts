import { sql, type SQL } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { db } from '@/db'
import { getHongKongDateString } from '@/lib/common/hong-kong-time'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'

const REWARD_TYPE_PERCENTAGE = 1
const REWARD_TYPE_INTEGRAL = 2
const REWARD_TYPE_GOODS = 3
const REWARD_TYPE_COUPON = 4
const REWARD_TYPE_GUARANTEE = 5

const REWARD_COIN_TYPE_INTEGRAL = 1
const REWARD_COIN_TYPE_BOX_COIN = 3

const BOX_TYPE_BOUNDLESS = 1
const BOX_TYPE_STAGES = 5

const GOODS_TYPE_BOX = 4
const SOURCE_BOX_ACTIVITY = 14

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

export type BoxActivityFilter = {
  boxType?: number | string
  code?: string
  boxName?: string
  userIdentity?: number | string
  startDate: string
  endDate: string
  goodsName?: string
  rewardType?: number | string
}

// 对齐 SaleService::boxActivityStatisticsSql
// 旧 Laravel when('字符串') 恒为真，故 boundless/stages/goods/coupon 始终 left join
function buildWhere(f: BoxActivityFilter): SQL[] {
  const parts: SQL[] = []
  if (f.boxType !== '' && f.boxType !== undefined && f.boxType !== null && Number(f.boxType) > 0) {
    parts.push(sql`bar.box_type = ${Number(f.boxType)}`)
  }
  if (f.code) parts.push(sql`u.code = ${f.code}`)
  if (f.boxName) {
    parts.push(sql`(b.name LIKE ${`%${f.boxName}%`} OR s.name LIKE ${`%${f.boxName}%`})`)
  }
  if (f.userIdentity !== '' && f.userIdentity !== undefined && f.userIdentity !== null && Number(f.userIdentity) >= 0) {
    parts.push(sql`u.user_identity = ${Number(f.userIdentity)}`)
  }
  if (f.startDate) parts.push(sql`bar.create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`bar.create_time <= ${toTs(f.endDate)}::timestamptz`)
  if (f.rewardType !== '' && f.rewardType !== undefined && f.rewardType !== null && Number(f.rewardType) > 0) {
    parts.push(sql`bar.reward_type = ${Number(f.rewardType)}`)
  }
  // 旧逻辑：goodsName 挂在 goods join 回调里的 where，非 join ON
  if (f.goodsName) parts.push(sql`g.name LIKE ${`%${f.goodsName}%`}`)
  return parts
}

function fromJoins(): SQL {
  return sql`
    FROM mh_box_activity_record AS bar
    LEFT JOIN mh_user AS u ON u.uid = bar.uid
    LEFT JOIN mh_boundless AS b ON b.boundless_id = bar.master_id
    LEFT JOIN mh_stages AS s ON s.stages_id = bar.master_id
    LEFT JOIN mh_goods AS g ON g.goods_id = bar.reward_value
    LEFT JOIN mh_coupon AS c ON c.coupon_id = bar.reward_value
  `
}

// 对齐 SaleService::boxActivityStatistics
export async function boxActivityStatistics(f: BoxActivityFilter) {
  const where = andWhere(buildWhere(f))
  const rows = await db.execute(sql`
    SELECT
      COALESCE(SUM(CASE
        WHEN bar.reward_type IN (${REWARD_TYPE_PERCENTAGE}, ${REWARD_TYPE_INTEGRAL})
          AND bar.reward_coin_type = ${REWARD_COIN_TYPE_INTEGRAL}
        THEN bar.reward_value ELSE 0 END), 0) AS sum_integral,
      COALESCE(SUM(CASE
        WHEN bar.reward_type IN (${REWARD_TYPE_PERCENTAGE}, ${REWARD_TYPE_INTEGRAL})
          AND bar.reward_coin_type = ${REWARD_COIN_TYPE_BOX_COIN}
        THEN bar.reward_value ELSE 0 END), 0) AS sum_box_coin,
      COALESCE(SUM(CASE
        WHEN bar.reward_type IN (${REWARD_TYPE_GOODS}, ${REWARD_TYPE_GUARANTEE})
        THEN g.cost_price ELSE 0 END), 0) AS sum_goods_cost_price,
      COALESCE(SUM(CASE
        WHEN bar.reward_type = ${REWARD_TYPE_COUPON}
        THEN bar.num ELSE 0 END), 0) AS sum_coupon_num
    ${fromJoins()}
    WHERE ${where}
  `)
  const row = rows.rows[0] as Record<string, unknown> | undefined
  return {
    sum_integral: num(row?.sum_integral),
    sum_box_coin: num(row?.sum_box_coin),
    sum_goods_cost_price: num(row?.sum_goods_cost_price),
    sum_coupon_num: num(row?.sum_coupon_num),
  }
}

export type BoxActivityRow = {
  code: string
  nickname: string
  phone: string
  box_activity_record_id: number
  reward_type: number
  reward_coin_type: number
  reward_value: number
  num: number
  create_time: string
  box_type: number
  order_id: number
  box_name: string | null
  goods_name: string | null
  cover_pic: string | null
  price: number | null
  cost_price: number | null
  recovery_price: number | null
  goods_type: number | null
  coupon_name: string | null
  attr_type: number | null
  attr_value: number | null
  min_price: number | null
  expire_type: number | null
  expire_day: number | null
  is_open?: number
}

// 对齐 SaleService::boxActivityStatisticsList
export async function boxActivityStatisticsList(page: number, limit: number, f: BoxActivityFilter) {
  const where = andWhere(buildWhere(f))
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    ${fromJoins()}
    WHERE ${where}
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      u.code, u.nickname, u.phone,
      bar.box_activity_record_id, bar.reward_type, bar.reward_coin_type, bar.reward_value,
      bar.num, bar.create_time, bar.box_type, bar.order_id,
      CASE
        WHEN bar.box_type = ${BOX_TYPE_BOUNDLESS} THEN b.name
        WHEN bar.box_type = ${BOX_TYPE_STAGES} THEN s.name
        ELSE NULL
      END AS box_name,
      CASE WHEN bar.reward_type IN (${REWARD_TYPE_GOODS}, ${REWARD_TYPE_GUARANTEE}) THEN g.name ELSE NULL END AS goods_name,
      CASE WHEN bar.reward_type IN (${REWARD_TYPE_GOODS}, ${REWARD_TYPE_GUARANTEE}) THEN g.cover_pic ELSE NULL END AS cover_pic,
      CASE WHEN bar.reward_type IN (${REWARD_TYPE_GOODS}, ${REWARD_TYPE_GUARANTEE}) THEN g.price ELSE NULL END AS price,
      CASE WHEN bar.reward_type IN (${REWARD_TYPE_GOODS}, ${REWARD_TYPE_GUARANTEE}) THEN g.cost_price ELSE NULL END AS cost_price,
      CASE WHEN bar.reward_type IN (${REWARD_TYPE_GOODS}, ${REWARD_TYPE_GUARANTEE}) THEN g.recovery_price ELSE NULL END AS recovery_price,
      CASE WHEN bar.reward_type IN (${REWARD_TYPE_GOODS}, ${REWARD_TYPE_GUARANTEE}) THEN g.goods_type ELSE NULL END AS goods_type,
      CASE WHEN bar.reward_type = ${REWARD_TYPE_COUPON} THEN c.name ELSE NULL END AS coupon_name,
      CASE WHEN bar.reward_type = ${REWARD_TYPE_COUPON} THEN c.attr_type ELSE NULL END AS attr_type,
      CASE WHEN bar.reward_type = ${REWARD_TYPE_COUPON} THEN c.attr_value ELSE NULL END AS attr_value,
      CASE WHEN bar.reward_type = ${REWARD_TYPE_COUPON} THEN c.min_price ELSE NULL END AS min_price,
      CASE WHEN bar.reward_type = ${REWARD_TYPE_COUPON} THEN c.expire_type ELSE NULL END AS expire_type,
      CASE WHEN bar.reward_type = ${REWARD_TYPE_COUPON} THEN c.expire_day ELSE NULL END AS expire_day
    ${fromJoins()}
    WHERE ${where}
    ORDER BY bar.create_time DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const domain = await getSourceDomainName() // 列表直接回完整封面 URL，避免 admin 依赖未刷新的 sysInit
  const raw = listRows.rows as Array<Record<string, unknown>>
  const list: BoxActivityRow[] = raw.map(v => {
    const goodsType = v.goods_type == null ? null : num(v.goods_type)
    const coverRaw = v.cover_pic == null ? null : String(v.cover_pic)
    const item: BoxActivityRow = {
      code: String(v.code ?? ''),
      nickname: String(v.nickname ?? ''),
      phone: String(v.phone ?? ''),
      box_activity_record_id: num(v.box_activity_record_id),
      reward_type: num(v.reward_type),
      reward_coin_type: num(v.reward_coin_type),
      reward_value: num(v.reward_value),
      num: num(v.num),
      create_time: formatTs(v.create_time),
      box_type: num(v.box_type),
      order_id: num(v.order_id),
      box_name: v.box_name == null ? null : String(v.box_name),
      goods_name: v.goods_name == null ? null : String(v.goods_name),
      cover_pic: coverRaw ? getFullPath(coverRaw, domain) : null,
      price: v.price == null ? null : num(v.price),
      cost_price: v.cost_price == null ? null : num(v.cost_price),
      recovery_price: v.recovery_price == null ? null : num(v.recovery_price),
      goods_type: goodsType,
      coupon_name: v.coupon_name == null ? null : String(v.coupon_name),
      attr_type: v.attr_type == null ? null : num(v.attr_type),
      attr_value: v.attr_value == null ? null : num(v.attr_value),
      min_price: v.min_price == null ? null : num(v.min_price),
      expire_type: v.expire_type == null ? null : num(v.expire_type),
      expire_day: v.expire_day == null ? null : num(v.expire_day),
    }
    return item
  })

  // 对齐旧 N+1：goods_type=盒子时查是否已开盒；批量 IN 结果等价
  const boxKeys = list
    .filter(i => i.goods_type === GOODS_TYPE_BOX)
    .map(i => ({ extendId: i.box_activity_record_id, orderId: i.order_id }))
  if (boxKeys.length > 0) {
    const openRows = await db.execute(sql`
      SELECT extend_id, main_order_id
      FROM mh_user_open_goods_box_records
      WHERE source_id = ${SOURCE_BOX_ACTIVITY}
        AND (${sql.join(
          boxKeys.map(k => sql`(extend_id = ${k.extendId} AND main_order_id = ${k.orderId})`),
          sql` OR `,
        )})
    `)
    const openSet = new Set(
      (openRows.rows as Array<{ extend_id: number, main_order_id: number }>).map(
        r => `${num(r.extend_id)}_${num(r.main_order_id)}`,
      ),
    )
    for (const item of list) {
      if (item.goods_type === GOODS_TYPE_BOX) {
        item.is_open = openSet.has(`${item.box_activity_record_id}_${item.order_id}`) ? 1 : 0
      }
    }
  }

  return { total, page, limit, list }
}

function rewardTypeName(rewardType: number): string {
  // 对齐旧 switch case '1'..'4'；5 保底未写 case，落默认空格
  switch (String(rewardType)) {
    case '1': return '百分比'
    case '2': return '福利赠送'
    case '3': return '商品'
    case '4': return '优惠券'
    default: return ' '
  }
}

function rewardName(item: BoxActivityRow): string {
  if (item.reward_type === REWARD_TYPE_GOODS || item.reward_type === REWARD_TYPE_GUARANTEE) {
    return item.goods_name || ''
  }
  if (item.reward_type === REWARD_TYPE_COUPON) return item.coupon_name || ''
  if (item.reward_coin_type === REWARD_COIN_TYPE_BOX_COIN) return '盲盒币'
  if (item.reward_type === REWARD_TYPE_PERCENTAGE || item.reward_type === REWARD_TYPE_INTEGRAL) return '平台币'
  return '-'
}

function excelRewardValue(item: BoxActivityRow): number | string {
  if (item.reward_type === REWARD_TYPE_GOODS || item.reward_type === REWARD_TYPE_GUARANTEE) {
    return fenToYuan(item.cost_price)
  }
  if (item.reward_type === REWARD_TYPE_COUPON) return '-'
  return fenToYuan(item.reward_value)
}

// 对齐 SaleService::outBoxActivityExcel
export async function outBoxActivityExcel(f: BoxActivityFilter): Promise<Buffer> {
  const listTotal = await boxActivityStatistics(f)
  const list = await boxActivityStatisticsList(1, 100000, f)

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('盲盒活动')
  ws.columns = [
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 },
    { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 },
  ]

  const h1 = ws.addRow(['', '', '', '', '', '平台币总额', '盲盒币总额', '商品总成本', '优惠券数量'])
  h1.font = { bold: true }
  h1.alignment = { vertical: 'middle', horizontal: 'center' }

  ws.addRow([
    '', '', '', '', '',
    symbolsFenToYuan(listTotal.sum_integral),
    symbolsFenToYuan(listTotal.sum_box_coin),
    symbolsFenToYuan(listTotal.sum_goods_cost_price),
    listTotal.sum_coupon_num,
  ]).alignment = { vertical: 'middle', horizontal: 'center' }

  const h2 = ws.addRow(['用户code', '昵称', '手机号', '玩法名称', '盲盒名称', '奖品类型', '奖品名称', '奖品金额', '奖品数量'])
  h2.font = { bold: true }
  h2.alignment = { vertical: 'middle', horizontal: 'center' }

  for (const value of list.list) {
    const playName =
      value.box_type === BOX_TYPE_BOUNDLESS ? '无限赏'
        : value.box_type === BOX_TYPE_STAGES ? '闯关' : '-'
    const row = ws.addRow([
      value.code,
      value.nickname,
      value.phone,
      playName,
      value.box_name,
      rewardTypeName(value.reward_type),
      rewardName(value),
      excelRewardValue(value),
      value.num,
    ])
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function boxActivityExcelFilename(startDate: string, endDate: string): string {
  if (startDate && endDate) {
    const a = startDate.slice(0, 10).replace(/-/g, '')
    const b = endDate.slice(0, 10).replace(/-/g, '')
    return `${a}_${b}BoxActivity.xlsx`
  }
  return `${getHongKongDateString().replace(/-/g, '')}BoxActivity.xlsx`
}
