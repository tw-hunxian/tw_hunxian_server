import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'

const GOODS_TYPE_BASE = 0
const GOODS_TYPE_BOX = 4
const STATUS_NORMAL = 0
const SORT_FIELDS = new Set([
  'price',
  'cost_price',
  'recovery_price',
  'recovery_rate',
  'pending_rate',
  'shipping_rate',
])
const SORT_VALUES = new Set(['asc', 'desc'])

function num(v: unknown): number {
  return Number(v ?? 0)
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
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  const h = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')} ${h}:${get('minute')}:${get('second')}`
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

export type GoodsSelectFilter = {
  page: number
  limit: number
  goodsName: string
  goodsId: string | number
  goodsType: string | number // ''=排除盒子；0+include=0/4；指定类型则筛该类型
  minCostPriceYuan: string | number
  maxCostPriceYuan: string | number
  includeGoodsBox: number // 0 排除 goods_type=4；1 在 type=0 时可含盒子
  sortField: string
  sortValue: string
}

// 对齐 GoodsModel::getGoodsSelect（选品下拉）；recovery_rate 等暂 stub 0
export async function getGoodsSelect(f: GoodsSelectFilter) {
  const page = f.page > 0 ? f.page : 1
  const limit = f.limit > 0 ? f.limit : 20
  const offset = (page - 1) * limit

  const minFen = yuanToFen(f.minCostPriceYuan)
  const maxFen = yuanToFen(f.maxCostPriceYuan)

  const parts: SQL[] = [sql`g.status = ${STATUS_NORMAL}`]

  if (f.goodsName) parts.push(sql`g.name LIKE ${`%${f.goodsName}%`}`)
  if (f.goodsId !== '' && f.goodsId != null && Number(f.goodsId) !== 0) {
    parts.push(sql`g.goods_id = ${Number(f.goodsId)}`)
  }
  if (minFen) parts.push(sql`g.cost_price >= ${minFen}`)
  if (maxFen) parts.push(sql`g.cost_price <= ${maxFen}`)

  const goodsTypeRaw = f.goodsType
  const hasGoodsType = goodsTypeRaw !== '' && goodsTypeRaw != null
  const goodsType = hasGoodsType ? Number(goodsTypeRaw) : NaN
  const includeBox = f.includeGoodsBox === 1

  // 对齐旧：goods_type > 0，或 type=0 且 include_goods_box=0 → 精确筛类型
  if (hasGoodsType && (goodsType > GOODS_TYPE_BASE || (goodsType === GOODS_TYPE_BASE && !includeBox))) {
    parts.push(sql`g.goods_type = ${goodsType}`)
  }

  const whereSql = andWhere(parts)

  // 额外 whereIn / 排除盒子
  let typeExtra: SQL = sql`TRUE`
  if (hasGoodsType && goodsType === GOODS_TYPE_BASE && includeBox) {
    typeExtra = sql`g.goods_type IN (${GOODS_TYPE_BASE}, ${GOODS_TYPE_BOX})`
  } else if (!hasGoodsType) {
    typeExtra = sql`g.goods_type != ${GOODS_TYPE_BOX}`
  }

  let orderSql: SQL = sql`g.goods_id DESC`
  if (f.sortField && f.sortValue && SORT_FIELDS.has(f.sortField) && SORT_VALUES.has(f.sortValue)) {
    // recovery_rate 等未 join 真表时按列名拼；白名单已校验
    const col = f.sortField
    orderSql =
      f.sortValue === 'asc'
        ? sql`${sql.raw(col)} ASC, g.goods_id DESC`
        : sql`${sql.raw(col)} DESC, g.goods_id DESC`
  }

  const countRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_goods AS g
    WHERE ${whereSql} AND ${typeExtra}
  `)
  const total = num((countRows.rows[0] as { total?: unknown } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      g.goods_id,
      g.goods_category_id,
      g.name,
      g.cover_pic,
      g.big_pic,
      g.detail,
      g.price,
      g.cost_price,
      g.recovery_price,
      g.goods_type,
      g.brand,
      g.size,
      g.material,
      g.is_presale,
      g.is_used,
      g.play_type,
      g.status,
      g.create_time,
      g.update_time,
      0 AS recovery_rate,
      0 AS pending_rate,
      0 AS shipping_rate
    FROM mh_goods AS g
    WHERE ${whereSql} AND ${typeExtra}
    ORDER BY ${orderSql}
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const list = listRows.rows.map((raw) => {
    const r = raw as Record<string, unknown>
    const coverRaw = r.cover_pic != null ? String(r.cover_pic) : ''
    const bigRaw = r.big_pic != null ? String(r.big_pic) : ''
    return {
      goods_id: num(r.goods_id),
      goods_category_id: num(r.goods_category_id),
      name: r.name != null ? String(r.name) : '',
      cover_pic: coverRaw ? getFullPath(coverRaw, domain) : '',
      big_pic: bigRaw ? getFullPath(bigRaw, domain) : '',
      detail: r.detail != null ? String(r.detail) : '',
      price: num(r.price),
      cost_price: num(r.cost_price),
      recovery_price: num(r.recovery_price),
      goods_type: num(r.goods_type),
      brand: r.brand != null ? String(r.brand) : '',
      size: r.size != null ? String(r.size) : '',
      material: r.material != null ? String(r.material) : '',
      is_presale: num(r.is_presale),
      is_used: num(r.is_used),
      play_type: r.play_type != null ? String(r.play_type) : '',
      status: num(r.status),
      create_time: formatTs(r.create_time),
      update_time: formatTs(r.update_time),
      recovery_rate: 0,
      pending_rate: 0,
      shipping_rate: 0,
    }
  })

  return { total, page, limit, list }
}
