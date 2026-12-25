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

const SOURCE_MAPPING: Record<number, string> = {
  [FROM_BOUNDLESS]: 'boundless_',
  [FROM_LIMITED]: 'limited_',
  [FROM_DIY]: 'diy_',
  [FROM_BARRIER]: 'stages_',
  [FROM_CASING]: 'casing_',
  [FROM_GOLDENKEY]: 'golden_',
  [FROM_KING]: 'king_',
  [FROM_TOUCH]: 'touch_',
}

const PLAY_SOURCE_IDS = [
  FROM_BOUNDLESS, FROM_LIMITED, FROM_DIY, FROM_BARRIER,
  FROM_CASING, FROM_GOLDENKEY, FROM_KING, FROM_TOUCH,
]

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

export type PlayFilter = {
  code?: string
  startDate: string
  endDate: string
}

function orderWhere(f: PlayFilter): SQL[] {
  const parts: SQL[] = [
    sql`o.is_pay = ${IS_PAY_YES}`,
    sql`o.is_refund = ${IS_REFUND_NO}`,
    sql`u.user_identity = ${COMMON_USER}`,
    sql`pb.action_status != ${ACTION_STATUS_DEL}`,
    sql`pb.action_status != ${ACTION_STATUS_UPGRADE}`,
    sql`pb.source_id != ${SOURCE_POINTS_MALL}`,
    sql`o.source_id IN (${sql.join(PLAY_SOURCE_IDS.map(id => sql`${id}`), sql`, `)})`,
  ]
  if (f.startDate) parts.push(sql`o.create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`o.create_time <= ${toTs(f.endDate)}::timestamptz`)
  if (f.code) parts.push(sql`u.code = ${f.code}`)
  return parts
}

function kingCommissionWhere(f: PlayFilter, uid?: number): SQL[] {
  const parts: SQL[] = [sql`u.user_identity = ${COMMON_USER}`]
  if (f.startDate) parts.push(sql`kc.create_time >= ${toTs(f.startDate)}::timestamptz`)
  if (f.endDate) parts.push(sql`kc.create_time <= ${toTs(f.endDate)}::timestamptz`)
  if (f.code) parts.push(sql`u.code = ${f.code}`)
  if (uid !== undefined) parts.push(sql`kc.receive_uid = ${uid}`)
  return parts
}

async function sumKingCommission(f: PlayFilter, uid?: number): Promise<number> {
  const where = andWhere(kingCommissionWhere(f, uid))
  const rows = await db.execute(sql`
    SELECT COALESCE(SUM(kc.integral), 0) AS total
    FROM mh_king_commission AS kc
    LEFT JOIN mh_user AS u ON u.uid = kc.receive_uid
    WHERE ${where}
  `)
  return num((rows.rows[0] as { total?: number } | undefined)?.total)
}

function emptyPlaySummary(): Record<string, number> {
  const res: Record<string, number> = {
    sum_cost_price: 0,
    sum_recovery_price: 0,
  }
  const fieldTypes = ['integral', 'price', 'box_coin', 'total_price', 'sum_cost_price', 'sum_recovery_price', 'profit']
  for (const prefix of Object.values(SOURCE_MAPPING)) {
    for (const field of fieldTypes) {
      res[`${prefix}${field}`] = 0
    }
    if (prefix === 'king_') res.king_commission = 0
  }
  return res
}

// 对齐 SaleService::playStatistics
export async function playStatistics(f: PlayFilter): Promise<Record<string, number>> {
  const where = andWhere(orderWhere(f))

  const rows = await db.execute(sql`
    SELECT
      source_id,
      COALESCE(SUM(integral), 0) AS integral,
      COALESCE(SUM(price), 0) AS price,
      COALESCE(SUM(box_coin), 0) AS box_coin,
      COALESCE(SUM(price + integral + box_coin), 0) AS total_price,
      COALESCE(SUM(sum_cost_price), 0) AS sum_cost_price,
      COALESCE(SUM(sum_recovery_price), 0) AS sum_recovery_price
    FROM (
      SELECT
        o.order_id,
        o.source_id,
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
      GROUP BY o.order_id, o.source_id, o.price, o.integral, o.box_coin
    ) ord
    GROUP BY source_id
  `)

  const res = emptyPlaySummary()
  let kingCommissionLoaded = false

  for (const value of rows.rows as Array<Record<string, unknown>>) {
    const sourceId = num(value.source_id)
    const prefix = SOURCE_MAPPING[sourceId]
    const totalPrice = num(value.total_price)
    const sumCost = num(value.sum_cost_price)
    const sumRecovery = num(value.sum_recovery_price)

    if (prefix) {
      res[`${prefix}integral`] += num(value.integral)
      res[`${prefix}price`] += num(value.price)
      res[`${prefix}box_coin`] += num(value.box_coin)
      res[`${prefix}total_price`] += totalPrice
      res[`${prefix}sum_cost_price`] += sumCost
      res[`${prefix}sum_recovery_price`] += sumRecovery

      if (sourceId === FROM_KING) {
        if (!kingCommissionLoaded) {
          res.king_commission = await sumKingCommission(f)
          kingCommissionLoaded = true
        }
        res[`${prefix}profit`] = Math.round((totalPrice - sumCost - sumRecovery - res.king_commission) * 100) / 100
      } else {
        res[`${prefix}profit`] = Math.round((totalPrice - sumCost - sumRecovery) * 100) / 100
      }
    }

    res.sum_cost_price += sumCost
    res.sum_recovery_price += sumRecovery
  }

  return res
}

export type PlayListRow = Record<string, string | number>

function emptyUserPlayRow(): Record<string, number> {
  const row: Record<string, number> = {}
  const fieldTypes = ['price', 'integral', 'box_coin', 'profit', 'sum_cost_price', 'sum_recovery_price']
  for (const prefix of Object.values(SOURCE_MAPPING)) {
    for (const field of fieldTypes) {
      row[`${prefix}${field}`] = 0
    }
    if (prefix === 'king_') row.king_commission = 0
  }
  return row
}

// 对齐 SaleService::playStatisticsList
export async function playStatisticsList(page: number, limit: number, f: PlayFilter) {
  const where = andWhere(orderWhere(f))
  const offset = (page - 1) * limit

  // 对齐旧：先按 order_id 聚合，再按 uid 分组后 count
  const totalCountRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM (
      SELECT ord.uid FROM (
        SELECT o.order_id, o.uid
        FROM mh_order AS o
        LEFT JOIN mh_user AS u ON o.uid = u.uid
        LEFT JOIN mh_prize_bag AS pb ON pb.order_id = o.order_id
        LEFT JOIN mh_goods AS g ON pb.goods_id = g.goods_id
        WHERE ${where}
        GROUP BY o.order_id, o.uid
      ) ord
      GROUP BY ord.uid
    ) t
  `)
  const total = num((totalCountRows.rows[0] as { total?: number } | undefined)?.total)

  const uidRows = await db.execute(sql`
    SELECT ord.uid, MAX(ord.order_id) AS max_order_id
    FROM (
      SELECT o.order_id, o.uid
      FROM mh_order AS o
      LEFT JOIN mh_user AS u ON o.uid = u.uid
      LEFT JOIN mh_prize_bag AS pb ON pb.order_id = o.order_id
      LEFT JOIN mh_goods AS g ON pb.goods_id = g.goods_id
      WHERE ${where}
      GROUP BY o.order_id, o.uid
    ) ord
    GROUP BY ord.uid
    ORDER BY MAX(ord.order_id) DESC
    OFFSET ${offset} LIMIT ${limit}
  `)
  const uids = (uidRows.rows as Array<{ uid: number }>).map(r => num(r.uid))
  if (uids.length === 0) {
    return { total, page, limit, list: [] as PlayListRow[] }
  }

  const uidList = sql.join(uids.map(id => sql`${id}`), sql`, `)
  const listRows = await db.execute(sql`
    SELECT
      uid,
      MAX(nickname) AS nickname,
      MAX(phone) AS phone,
      MAX(code) AS code,
      source_id,
      COALESCE(SUM(integral), 0) AS integral,
      COALESCE(SUM(price), 0) AS price,
      COALESCE(SUM(box_coin), 0) AS box_coin,
      COALESCE(SUM(price + integral + box_coin), 0) AS total_price,
      COALESCE(SUM(sum_cost_price), 0) AS total_cost_price,
      COALESCE(SUM(sum_recovery_price), 0) AS total_recovery_price,
      MAX(order_id) AS order_id
    FROM (
      SELECT
        o.order_id,
        o.price,
        o.integral,
        o.box_coin,
        o.uid,
        o.source_id,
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
        AND o.uid IN (${uidList})
      GROUP BY o.order_id, o.price, o.integral, o.box_coin, o.uid, o.source_id, u.nickname, u.phone, u.code
    ) ord
    GROUP BY uid, source_id
    ORDER BY MAX(order_id) DESC
  `)

  const res: Record<number, PlayListRow> = {}
  for (const uid of uids) {
    res[uid] = { uid, nickname: '', phone: '', code: '', ...emptyUserPlayRow() }
  }

  for (const value of listRows.rows as Array<Record<string, unknown>>) {
    const uid = num(value.uid)
    if (!res[uid]) continue
    res[uid].uid = uid
    res[uid].nickname = String(value.nickname ?? '')
    res[uid].phone = String(value.phone ?? '')
    res[uid].code = String(value.code ?? '')

    const sourceId = num(value.source_id)
    const prefix = SOURCE_MAPPING[sourceId]
    if (!prefix) continue

    const price = num(value.price)
    const integral = num(value.integral)
    const boxCoin = num(value.box_coin)
    const totalPrice = num(value.total_price)
    const totalCost = num(value.total_cost_price)
    const totalRecovery = num(value.total_recovery_price)

    res[uid][`${prefix}price`] = price
    res[uid][`${prefix}integral`] = integral
    res[uid][`${prefix}box_coin`] = boxCoin
    res[uid][`${prefix}sum_cost_price`] = totalCost
    res[uid][`${prefix}sum_recovery_price`] = totalRecovery
    res[uid][`${prefix}profit`] = Math.round((totalPrice - totalCost - totalRecovery) * 100) / 100

    if (sourceId === FROM_KING) {
      const kingCommission = await sumKingCommission(f, uid)
      res[uid].king_commission = kingCommission
      // 对齐旧 isset($res[$uid]['king_profit'])：默认已初始化，始终重算
      if (res[uid].king_profit !== undefined) {
        res[uid][`${prefix}profit`] = Math.round((totalPrice - totalCost - totalRecovery - kingCommission) * 100) / 100
      }
    }
  }

  // 保持分页 uid 顺序（对齐旧 sort 后仍按页内用户）
  const list = uids.map(uid => res[uid]).filter(Boolean)
  return { total, page, limit, list }
}

function playRatioFields(row: Record<string, number | string>) {
  const n = (k: string) => num(row[k])
  const totalPrice =
    n('boundless_integral') + n('boundless_price')
    + n('limited_integral') + n('limited_price')
    + n('diy_integral') + n('diy_price')
    + n('stages_integral') + n('stages_price')
    + n('casing_integral') + n('casing_price')
    + n('golden_integral') + n('golden_price')
    + n('king_integral') + n('king_price')
    + n('touch_integral') + n('touch_price')
  const boundlessRatio = totalPrice > 0 ? Math.round(((n('boundless_integral') + n('boundless_price')) / totalPrice) * 10000) / 100 : 0
  const limitedRatio = totalPrice > 0 ? Math.round(((n('limited_integral') + n('limited_price')) / totalPrice) * 10000) / 100 : 0
  const diyRatio = totalPrice > 0 ? Math.round(((n('diy_integral') + n('diy_price')) / totalPrice) * 10000) / 100 : 0
  const stagesRatio = totalPrice > 0 ? Math.round(((n('stages_integral') + n('stages_price')) / totalPrice) * 10000) / 100 : 0
  const casingRatio = totalPrice > 0 ? Math.round(((n('casing_integral') + n('casing_price')) / totalPrice) * 10000) / 100 : 0
  const goldenRatio = totalPrice > 0 ? Math.round(((n('golden_integral') + n('golden_price')) / totalPrice) * 10000) / 100 : 0
  const kingRatio = totalPrice > 0 ? Math.round(((n('king_integral') + n('king_price')) / totalPrice) * 10000) / 100 : 0
  // 对齐旧：touch 用 100 减其余占比
  const touchRatio = totalPrice > 0
    ? Math.round((100 - boundlessRatio - limitedRatio - diyRatio - stagesRatio - casingRatio - goldenRatio - kingRatio) * 10000) / 10000
    : 0
  return { boundlessRatio, limitedRatio, diyRatio, stagesRatio, casingRatio, goldenRatio, kingRatio, touchRatio }
}

export async function outPlayExcel(f: PlayFilter): Promise<Buffer> {
  const listTotal = await playStatistics(f)
  const { list } = await playStatisticsList(1, 100000, f)
  const ratios = playRatioFields(listTotal)

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('玩法总计')
  for (let i = 0; i < 52; i++) {
    ws.getColumn(i + 1).width = i < 3 ? 15 : 25
  }

  const header1 = [
    '', '', '',
    '无限赏平台币总流水', '无限赏现金总流水', '无限赏流水总占比', '无限赏总成本', '无限赏总分解', '无限赏总盈亏',
    '一番赏平台币总流水', '一番赏现金总流水', '一番赏流水总占比', '一番赏总成本', '一番赏总分解', '一番赏总盈亏',
    'DIY平台币总流水', 'DIY现金总流水', 'DIY流水总占比', 'DIY总成本', 'DIY总分解', 'DIY总盈亏',
    '闯关赏平台币总流水', '闯关赏现金总流水', '闯关赏流水总占比', '闯关赏总成本', '闯关赏总分解', '闯关赏总盈亏',
    '箱子赏平台币总流水', '箱子赏现金总流水', '箱子赏流水总占比', '箱子赏总成本', '箱子赏总分解', '箱子赏总盈亏',
    '钥匙赏平台币总流水', '钥匙赏现金总流水', '钥匙赏流水总占比', '钥匙赏总成本', '钥匙赏总分解', '钥匙赏总盈亏',
    '魔王赏平台币总流水', '魔王赏现金总流水', '魔王赏流水总占比', '魔王赏总成本', '魔王赏总分解', '魔王赏佣金', '魔王赏总盈亏',
    '对对碰平台币总流水', '对对碰现金总流水', '对对碰流水总占比', '对对碰总成本', '对对碰总分解', '对对碰总盈亏',
  ]
  const h1 = ws.addRow(header1)
  h1.font = { bold: true }
  h1.alignment = { vertical: 'middle', horizontal: 'center' }

  ws.addRow([
    '', '', '',
    symbolsFenToYuan(listTotal.boundless_integral),
    symbolsFenToYuan(listTotal.boundless_price),
    `${ratios.boundlessRatio}%`,
    symbolsFenToYuan(listTotal.boundless_sum_cost_price),
    symbolsFenToYuan(listTotal.boundless_sum_recovery_price),
    symbolsFenToYuan(listTotal.boundless_profit),
    symbolsFenToYuan(listTotal.limited_integral),
    symbolsFenToYuan(listTotal.limited_price),
    `${ratios.limitedRatio}%`,
    symbolsFenToYuan(listTotal.limited_sum_cost_price),
    symbolsFenToYuan(listTotal.limited_sum_recovery_price),
    symbolsFenToYuan(listTotal.limited_profit),
    symbolsFenToYuan(listTotal.diy_integral),
    symbolsFenToYuan(listTotal.diy_price),
    `${ratios.diyRatio}%`,
    symbolsFenToYuan(listTotal.diy_sum_cost_price),
    symbolsFenToYuan(listTotal.diy_sum_recovery_price),
    symbolsFenToYuan(listTotal.diy_profit),
    symbolsFenToYuan(listTotal.stages_integral),
    symbolsFenToYuan(listTotal.stages_price),
    `${ratios.stagesRatio}%`,
    symbolsFenToYuan(listTotal.stages_sum_cost_price),
    symbolsFenToYuan(listTotal.stages_sum_recovery_price),
    symbolsFenToYuan(listTotal.stages_profit),
    symbolsFenToYuan(listTotal.casing_integral),
    symbolsFenToYuan(listTotal.casing_price),
    `${ratios.casingRatio}%`,
    symbolsFenToYuan(listTotal.casing_sum_cost_price),
    symbolsFenToYuan(listTotal.casing_sum_recovery_price),
    symbolsFenToYuan(listTotal.casing_profit),
    symbolsFenToYuan(listTotal.golden_integral),
    symbolsFenToYuan(listTotal.golden_price),
    `${ratios.goldenRatio}%`,
    symbolsFenToYuan(listTotal.golden_sum_cost_price),
    symbolsFenToYuan(listTotal.golden_sum_recovery_price),
    symbolsFenToYuan(listTotal.golden_profit),
    symbolsFenToYuan(listTotal.king_integral),
    symbolsFenToYuan(listTotal.king_price),
    `${ratios.kingRatio}%`,
    symbolsFenToYuan(listTotal.king_sum_cost_price),
    symbolsFenToYuan(listTotal.king_sum_recovery_price),
    symbolsFenToYuan(listTotal.king_commission),
    symbolsFenToYuan(listTotal.king_profit),
    symbolsFenToYuan(listTotal.touch_integral),
    symbolsFenToYuan(listTotal.touch_price),
    `${ratios.touchRatio}%`,
    symbolsFenToYuan(listTotal.touch_sum_cost_price),
    symbolsFenToYuan(listTotal.touch_sum_recovery_price),
    symbolsFenToYuan(listTotal.touch_profit),
  ]).alignment = { vertical: 'middle', horizontal: 'center' }

  const header2 = [
    '用户code', '昵称', '手机号',
    '无限赏平台币流水', '无限赏现金流水', '无限赏流水占比', '无限赏成本', '无限赏分解', '无限赏盈亏',
    '一番赏平台币流水', '一番赏现金流水', '一番赏流水占比', '一番赏成本', '一番赏分解', '一番赏盈亏',
    'DIY平台币流水', 'DIY现金流水', 'DIY流水占比', 'DIY成本', 'DIY分解', 'DIY盈亏',
    '闯关赏平台币流水', '闯关赏现金流水', '闯关赏流水占比', '闯关赏成本', '闯关赏分解', '闯关赏盈亏',
    '箱子赏平台币流水', '箱子赏现金流水', '箱子赏流水占比', '箱子赏成本', '箱子赏分解', '箱子赏盈亏',
    '钥匙赏平台币流水', '钥匙赏现金流水', '钥匙赏流水占比', '钥匙赏成本', '钥匙赏分解', '钥匙赏盈亏',
    '魔王赏平台币流水', '魔王赏现金流水', '魔王赏流水占比', '魔王赏成本', '魔王赏分解', '魔王赏佣金', '魔王赏盈亏',
    '对对碰平台币流水', '对对碰现金流水', '对对碰流水占比', '对对碰成本', '对对碰分解', '对对碰盈亏',
  ]
  const h2 = ws.addRow(header2)
  h2.font = { bold: true }
  h2.alignment = { vertical: 'middle', horizontal: 'center' }

  for (const value of list) {
    const r = playRatioFields(value)
    const row = ws.addRow([
      value.code,
      value.nickname,
      value.phone,
      symbolsFenToYuan(value.boundless_integral),
      symbolsFenToYuan(value.boundless_price),
      `${r.boundlessRatio}%`,
      symbolsFenToYuan(value.boundless_sum_cost_price),
      symbolsFenToYuan(value.boundless_sum_recovery_price),
      symbolsFenToYuan(value.boundless_profit),
      symbolsFenToYuan(value.limited_integral),
      symbolsFenToYuan(value.limited_price),
      `${r.limitedRatio}%`,
      symbolsFenToYuan(value.limited_sum_cost_price),
      symbolsFenToYuan(value.limited_sum_recovery_price),
      symbolsFenToYuan(value.limited_profit),
      symbolsFenToYuan(value.diy_integral),
      symbolsFenToYuan(value.diy_price),
      `${r.diyRatio}%`,
      symbolsFenToYuan(value.diy_sum_cost_price),
      symbolsFenToYuan(value.diy_sum_recovery_price),
      symbolsFenToYuan(value.diy_profit),
      symbolsFenToYuan(value.stages_integral),
      symbolsFenToYuan(value.stages_price),
      `${r.stagesRatio}%`,
      symbolsFenToYuan(value.stages_sum_cost_price),
      symbolsFenToYuan(value.stages_sum_recovery_price),
      symbolsFenToYuan(value.stages_profit),
      symbolsFenToYuan(value.casing_integral),
      symbolsFenToYuan(value.casing_price),
      `${r.casingRatio}%`,
      symbolsFenToYuan(value.casing_sum_cost_price),
      symbolsFenToYuan(value.casing_sum_recovery_price),
      symbolsFenToYuan(value.casing_profit),
      symbolsFenToYuan(value.golden_integral),
      symbolsFenToYuan(value.golden_price),
      `${r.goldenRatio}%`,
      symbolsFenToYuan(value.golden_sum_cost_price),
      symbolsFenToYuan(value.golden_sum_recovery_price),
      symbolsFenToYuan(value.golden_profit),
      symbolsFenToYuan(value.king_integral),
      symbolsFenToYuan(value.king_price),
      `${r.kingRatio}%`,
      symbolsFenToYuan(value.king_sum_cost_price),
      symbolsFenToYuan(value.king_sum_recovery_price),
      symbolsFenToYuan(value.king_commission),
      symbolsFenToYuan(value.king_profit),
      symbolsFenToYuan(value.touch_integral),
      symbolsFenToYuan(value.touch_price),
      `${r.touchRatio}%`,
      symbolsFenToYuan(value.touch_sum_cost_price),
      symbolsFenToYuan(value.touch_sum_recovery_price),
      symbolsFenToYuan(value.touch_profit),
    ])
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function playExcelFilename(startDate: string, endDate: string): string {
  if (startDate && endDate) {
    const a = startDate.slice(0, 10).replace(/-/g, '')
    const b = endDate.slice(0, 10).replace(/-/g, '')
    return `${a}_${b}Play.xlsx`
  }
  return `${getHongKongDateString().replace(/-/g, '')}Play.xlsx`
}
