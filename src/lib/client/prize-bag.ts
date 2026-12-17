import 'server-only'
import { and, asc, desc, eq, ne, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoods, mhPrizeBag } from '@/db/schema'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { dbTimestampGte, dbTimestampLte, parseHongKongDatetimeLocal } from '@/lib/common/hong-kong-time'

// 对齐 PrizeBagModel action / source 常量（仅 lists 用到的）
export const ACTION_STATUS_NORMAL = 0
export const ACTION_STATUS_LOCK = 1
export const ACTION_STATUS_UNBOX = 5
export const ACTION_STATUS_GOODSBOX = 7
export const SOURCE_CASING = 6 // lists 入参 action=6 时走宝箱 UNION（与旧库巧合同值）
export const SOURCE_POINTS_MALL = 20
export const CASING_ATTR_TYPE_BOX = 2
export const CASING_IS_UNBOX_NO = 0

export type PrizeBagListItem = {
  goods_id: number
  name: string
  cover_pic: string
  price: number
  cost_price: number
  recovery_price: number
  is_presale?: number
  num: number
  source_id?: number
  action_status?: number
  casing_box_id?: number
}

export type PrizeBagListParams = {
  page: number
  pageSize: number
  uid: number
  action: number
  source: string
  sortField: string
  sortValue: string
  startTime: string
  endTime: string
}

// 1:1 迁移 PrizeBagModel::getClientUserPrizeBagList（赏品/保险箱 Tab）
async function getClientUserPrizeBagList(params: PrizeBagListParams) {
  const { page, pageSize, uid, action, source, sortField, sortValue, startTime, endTime } = params
  // source=roll 时同时取正常+盲盒商品，并排除积分商城来源（与旧库一致）
  const actionStatuses = source === 'roll'
    ? [ACTION_STATUS_NORMAL, ACTION_STATUS_GOODSBOX]
    : [action]

  const conditions = [
    eq(mhPrizeBag.uid, uid),
    sql`${mhPrizeBag.actionStatus} IN (${sql.join(actionStatuses.map(v => sql`${v}`), sql`, `)})`,
  ]
  if (source === 'roll') {
    conditions.push(ne(mhPrizeBag.sourceId, SOURCE_POINTS_MALL))
  }
  if (startTime) {
    const start = parseHongKongDatetimeLocal(startTime)
    if (start) conditions.push(dbTimestampGte(mhPrizeBag.createTime, start))
  }
  if (endTime) {
    const end = parseHongKongDatetimeLocal(endTime)
    if (end) conditions.push(dbTimestampLte(mhPrizeBag.createTime, end))
  }

  // PG 严格 GROUP BY：source_id / create_time 用聚合，对应 MySQL 松散分组取任意/最新值
  const grouped = db
    .select({
      goodsId: mhPrizeBag.goodsId,
      name: mhGoods.name,
      coverPic: mhGoods.coverPic,
      price: mhGoods.price,
      costPrice: mhGoods.costPrice,
      recoveryPrice: mhGoods.recoveryPrice,
      isPresale: mhGoods.isPresale,
      num: sql<number>`count(${mhPrizeBag.goodsId})::int`.as('num'),
      sourceId: sql<number>`max(${mhPrizeBag.sourceId})::int`.as('source_id'),
      maxCreateTime: sql`max(${mhPrizeBag.createTime})`.as('max_create_time'),
    })
    .from(mhPrizeBag)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhPrizeBag.goodsId))
    .where(and(...conditions))
    .groupBy(
      mhPrizeBag.goodsId,
      mhGoods.name,
      mhGoods.coverPic,
      mhGoods.price,
      mhGoods.costPrice,
      mhGoods.recoveryPrice,
      mhGoods.isPresale,
    )
    .as('bag_grouped')

  const countRows = await db.select({ total: sql<number>`count(*)::int` }).from(grouped)
  const total = Number(countRows[0]?.total ?? 0)

  // 未传排序时默认按回收价降序，再按最新入手时间（与旧库 orderBy + orderByRaw 一致）
  const priceOrder = sortField === 'recovery_price' && sortValue === 'asc'
    ? asc(grouped.recoveryPrice)
    : desc(grouped.recoveryPrice)

  const rows = await db
    .select()
    .from(grouped)
    .orderBy(priceOrder, desc(grouped.maxCreateTime))
    .limit(pageSize)
    .offset(pageSize * (page - 1))

  const domain = await getSourceDomainName()
  const list: PrizeBagListItem[] = rows.map((item) => ({
    goods_id: Number(item.goodsId ?? 0),
    name: item.name ?? '',
    cover_pic: getFullPath(item.coverPic, domain),
    price: fenToYuan(item.price),
    cost_price: fenToYuan(item.costPrice),
    recovery_price: fenToYuan(item.recoveryPrice),
    is_presale: Number(item.isPresale ?? 0),
    num: Number(item.num ?? 0),
    source_id: Number(item.sourceId ?? 0),
  }))

  return { total, list }
}

// 1:1 迁移 PrizeBagModel::getUserBoxBagList（宝箱 Tab：盲盒商品 UNION 未拆箱子）
async function getUserBoxBagList(page: number, pageSize: number, uid: number) {
  // 旧库 MySQL 松散 GROUP BY；PG 用 max() 聚合非分组列，语义对齐「每组取一条展示」
  const unionSql = sql`
    SELECT 0 AS casing_box_id, b.goods_id, g.name, g.cover_pic, b.action_status,
      0 AS price, 0 AS cost_price, 0 AS recovery_price,
      max(b.create_time) AS create_time, count(b.goods_id)::int AS num
    FROM mh_prize_bag AS b
    JOIN mh_goods AS g ON g.goods_id = b.goods_id
    WHERE b.uid = ${uid} AND b.action_status = ${ACTION_STATUS_GOODSBOX}
    GROUP BY b.goods_id, g.name, g.cover_pic, b.action_status
    UNION ALL
    SELECT bx.casing_box_id, max(o.goods_id)::bigint AS goods_id, bx.name, bx.cover_pic,
      ${ACTION_STATUS_UNBOX} AS action_status,
      0 AS price, 0 AS cost_price, 0 AS recovery_price,
      max(o.create_time) AS create_time, count(o.casing_order_id)::int AS num
    FROM mh_casing_order AS o
    JOIN mh_casing_box AS bx ON bx.casing_box_id = o.attr_value
    WHERE o.uid = ${uid} AND o.attr_type = ${CASING_ATTR_TYPE_BOX} AND o.is_unbox = ${CASING_IS_UNBOX_NO}
    GROUP BY o.attr_value, bx.casing_box_id, bx.name, bx.cover_pic
  `

  const countRes = await db.execute(sql`SELECT count(*)::int AS total FROM (${unionSql}) AS a`)
  const total = Number((countRes.rows[0] as { total?: number } | undefined)?.total ?? 0)

  const offset = pageSize * (page - 1)
  const listRes = await db.execute(sql`
    SELECT * FROM (${unionSql}) AS a
    ORDER BY create_time DESC NULLS LAST, num DESC
    LIMIT ${pageSize} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const list: PrizeBagListItem[] = (listRes.rows as Array<Record<string, unknown>>).map((item) => ({
    casing_box_id: Number(item.casing_box_id ?? 0),
    goods_id: Number(item.goods_id ?? 0),
    name: String(item.name ?? ''),
    cover_pic: getFullPath(String(item.cover_pic ?? ''), domain),
    action_status: Number(item.action_status ?? 0),
    price: 0,
    cost_price: 0,
    recovery_price: 0,
    num: Number(item.num ?? 0),
  }))

  return { total, list }
}

// 对齐 PrizeBagController::lists 分支
export async function getPrizeBagLists(params: PrizeBagListParams) {
  // action=6（SOURCE_CASING）走宝箱列表，不转分、不带 is_presale
  if (params.action === SOURCE_CASING) {
    return getUserBoxBagList(params.page, params.pageSize, params.uid)
  }
  return getClientUserPrizeBagList(params)
}
