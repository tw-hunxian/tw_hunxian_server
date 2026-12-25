import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'

const GOODS_TYPE_BASE = 0
const GOODS_TYPE_BOX = 4
const SORT_FIELDS = new Set(['price', 'cost_price', 'recovery_price'])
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
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '00'
  const h = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')} ${h}:${get('minute')}:${get('second')}`
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

export type GoodsListFilter = {
  page: number
  limit: number
  name: string
  goodsCategoryId: string | number
  minCostPriceYuan: string | number
  maxCostPriceYuan: string | number
  isPresale: number | null // null=不筛；对齐旧 isset
  sortField: string
  sortValue: string
  isDelete: number
  goodsType: number // -1=不额外筛类型
}

// 对齐 GoodsModel::getList：仅 goods_type IN (0,4)，status 作 is_delete
export async function getGoodsList(f: GoodsListFilter) {
  const page = f.page > 0 ? f.page : 1
  const limit = f.limit > 0 ? f.limit : 20
  const offset = (page - 1) * limit

  const minFen = yuanToFen(f.minCostPriceYuan)
  const maxFen = yuanToFen(f.maxCostPriceYuan)

  const parts: SQL[] = [
    sql`g.status = ${f.isDelete}`,
    sql`g.goods_type IN (${GOODS_TYPE_BASE}, ${GOODS_TYPE_BOX})`,
  ]

  // 对齐旧 !empty($goodsCategoryId)
  if (f.goodsCategoryId !== '' && f.goodsCategoryId != null && Number(f.goodsCategoryId) !== 0) {
    parts.push(sql`g.goods_category_id = ${Number(f.goodsCategoryId)}`)
  }
  // 对齐旧 !empty($minCostPrice)：yuanToFen(0)=0，empty(0) 为真故不筛
  if (minFen) parts.push(sql`g.cost_price >= ${minFen}`)
  if (maxFen) parts.push(sql`g.cost_price <= ${maxFen}`)
  if (f.isPresale !== null) parts.push(sql`g.is_presale = ${f.isPresale}`)
  if (f.name) parts.push(sql`g.name LIKE ${`%${f.name}%`}`)
  if (f.goodsType >= 0) parts.push(sql`g.goods_type = ${f.goodsType}`)

  const whereSql = andWhere(parts)

  let orderSql: SQL = sql`g.goods_id DESC`
  if (f.sortField && f.sortValue && SORT_FIELDS.has(f.sortField) && SORT_VALUES.has(f.sortValue)) {
    // 白名单已校验，拼列名；对齐旧 orderBy($sortField, $sortValue) 无表前缀
    orderSql =
      f.sortValue === 'asc'
        ? f.sortField === 'price'
          ? sql`price ASC`
          : f.sortField === 'cost_price'
            ? sql`cost_price ASC`
            : sql`recovery_price ASC`
        : f.sortField === 'price'
          ? sql`price DESC`
          : f.sortField === 'cost_price'
            ? sql`cost_price DESC`
            : sql`recovery_price DESC`
  }

  const countRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_goods AS g
    LEFT JOIN mh_goods_category AS gc ON g.goods_category_id = gc.goods_category_id
    WHERE ${whereSql}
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
      g.status AS is_delete,
      g.create_time,
      g.update_time,
      gc.name AS goods_category_name
    FROM mh_goods AS g
    LEFT JOIN mh_goods_category AS gc ON g.goods_category_id = gc.goods_category_id
    WHERE ${whereSql}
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
      is_delete: num(r.is_delete),
      create_time: formatTs(r.create_time),
      update_time: formatTs(r.update_time),
      goods_category_name: r.goods_category_name != null ? String(r.goods_category_name) : null,
    }
  })

  return { total, page, limit, list }
}

// 对齐 GoodsCategoryController::getGoodsCategory：下拉 id+name，按 weigh DESC
export async function getGoodsCategoryOptions() {
  const rows = await db.execute(sql`
    SELECT goods_category_id, name
    FROM mh_goods_category
    WHERE status = 0
    ORDER BY weigh DESC
  `)
  return rows.rows.map((raw) => {
    const r = raw as Record<string, unknown>
    return {
      goods_category_id: num(r.goods_category_id),
      name: r.name != null ? String(r.name) : '',
    }
  })
}
