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

export type GiftFilter = {
  code?: string
  adminId?: number | string
  startDate: string
  endDate: string
  goodName?: string
  userIdentity?: number | string
}

function buildWhere(f: GiftFilter): SQL[] {
  const parts: SQL[] = []
  if (f.code) parts.push(sql`mu.code = ${f.code}`)
  if (f.adminId !== '' && f.adminId !== undefined && f.adminId !== null && Number(f.adminId) > 0) {
    parts.push(sql`mo.admin_id = ${Number(f.adminId)}`)
  }
  if (f.startDate && f.endDate) {
    parts.push(sql`mo.create_time >= ${toTs(f.startDate)}::timestamptz`)
    parts.push(sql`mo.create_time <= ${toTs(f.endDate)}::timestamptz`)
  }
  if (f.goodName) parts.push(sql`mb.name LIKE ${`%${f.goodName}%`}`)
  // 对齐旧 `if ($userIdentity >= 0)`：默认 0 也筛普通账号
  if (f.userIdentity !== '' && f.userIdentity !== undefined && f.userIdentity !== null && Number(f.userIdentity) >= 0) {
    parts.push(sql`mu.user_identity = ${Number(f.userIdentity)}`)
  }
  return parts
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

export type GiftRow = {
  uid: number
  username: string
  code: string
  phone: string
  goods_id: number
  name: string
  count: number
  price: number
  cost_price: number
  recovery_price: number
  goods_type: number
  nickname: string
  remark: string
  create_time: string
  totalValue: number
}

// 对齐 SaleService::getGiftStatistics
export async function getGiftStatistics(
  page: number,
  limit: number,
  f: GiftFilter,
  type: 0 | 1, // 0 列表 1 汇总（仅当前页合计，对齐旧 quirks）
) {
  const where = andWhere(buildWhere(f))
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM (
      SELECT 1
      FROM mh_sys_goods_give_log AS mo
      LEFT JOIN mh_user AS mu ON mu.uid = mo.uid
      LEFT JOIN mh_goods AS mb ON mb.goods_id = mo.goods_id
      LEFT JOIN mh_admin AS ma ON ma.admin_id = mo.admin_id
      WHERE ${where}
      GROUP BY mu.nickname, mu.code, mu.phone, mb.name, mb.price, mb.cost_price, mb.recovery_price, ma.nickname, mo.create_time
    ) t
  `)
  const total = num(( (totalRows.rows[0])  as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      mu.nickname AS username,
      mu.uid,
      mu.code,
      mu.phone,
      mb.goods_id,
      mb.name,
      mb.price,
      mb.cost_price,
      mb.recovery_price,
      mb.goods_type,
      ma.nickname,
      mo.remark,
      mo.create_time,
      COUNT(*)::int AS count,
      COALESCE(SUM(mb.cost_price), 0)::bigint AS "totalValue",
      MAX(mo.sys_goods_give_log_id) AS max_id
    FROM mh_sys_goods_give_log AS mo
    LEFT JOIN mh_user AS mu ON mu.uid = mo.uid
    LEFT JOIN mh_goods AS mb ON mb.goods_id = mo.goods_id
    LEFT JOIN mh_admin AS ma ON ma.admin_id = mo.admin_id
    WHERE ${where}
    GROUP BY
      mu.nickname, mu.uid, mu.code, mu.phone,
      mb.goods_id, mb.name, mb.price, mb.cost_price, mb.recovery_price, mb.goods_type,
      ma.nickname, mo.remark, mo.create_time
    ORDER BY max_id DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const raw = listRows.rows as Array<Record<string, unknown>>
  const listData: GiftRow[] = []
  let numSum = 0
  let totalValueSum = 0
  for (const value of raw) {
    const count = num(value.count)
    const totalValue = num(value.totalValue)
    listData.push({
      uid: num(value.uid),
      username: String(value.username ?? ''),
      code: String(value.code ?? ''),
      phone: String(value.phone ?? ''),
      goods_id: num(value.goods_id),
      name: String(value.name ?? ''),
      count,
      price: num(value.price),
      cost_price: num(value.cost_price),
      recovery_price: num(value.recovery_price),
      goods_type: num(value.goods_type),
      nickname: String(value.nickname ?? ''),
      remark: String(value.remark ?? ''),
      create_time: formatTs(value.create_time),
      totalValue,
    })
    numSum += count
    totalValueSum += totalValue
  }

  if (type === 0) {
    return { total, page, limit, list: listData }
  }
  // type=1：对齐旧版只汇总本页（giftStatisticsList 用 page=1 limit=1000）
  return { totalNumberOfGiveaways: numSum, totalValue: totalValueSum }
}

export async function buildGiftExcel(f: GiftFilter): Promise<Buffer> {
  const list = await getGiftStatistics(1, 100000, f, 0) as { list: GiftRow[] }
  const list1 = await getGiftStatistics(1, 1000, f, 1) as { totalNumberOfGiveaways: number, totalValue: number }

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('赏品统计')
  ws.columns = [
    { width: 15 }, { width: 15 }, { width: 50 }, { width: 15 },
    { width: 15 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 },
  ]

  const h1 = ws.addRow(['', '', '', '赠品总数', '赠品总价值', '', '', '', ''])
  h1.font = { bold: true }
  h1.alignment = { vertical: 'middle', horizontal: 'center' }
  ws.addRow(['', '', '', list1.totalNumberOfGiveaways, fenToYuan(list1.totalValue), '', '', '', ''])
    .alignment = { vertical: 'middle', horizontal: 'center' }

  const h2 = ws.addRow(['用户', '手机', '商品', '数量', '售价', '成本价', '分解价', '操作人', '赠送时间'])
  h2.font = { bold: true }
  h2.alignment = { vertical: 'middle', horizontal: 'center' }

  for (const value of list.list) {
    const row = ws.addRow([
      value.code,
      value.phone,
      value.name,
      value.count,
      fenToYuan(value.price),
      fenToYuan(value.cost_price),
      fenToYuan(value.recovery_price),
      value.nickname,
      value.create_time,
    ])
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function giftExcelFilename(startDate: string, endDate: string): string {
  if (startDate && endDate) {
    const a = startDate.slice(0, 10).replace(/-/g, '')
    const b = endDate.slice(0, 10).replace(/-/g, '')
    return `${a}_${b}Gift.xlsx`
  }
  return `${getHongKongDateString().replace(/-/g, '')}Gift.xlsx`
}
