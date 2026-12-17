import 'server-only'
import { sql } from 'drizzle-orm'
import { db } from '@/db'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'

interface SearchRow {
  id: number
  box_type: number
  type_name: string
  type_code: string
  name: string
  cover_pic: string
  price: number
  weigh: number
  create_time: string | Date | null
  discounts_rate: number
}

interface PrizeItemRow {
  name: string
  cover_pic: string
  price: number
  level: string
}

async function getBoxPrizeItems(boxType: number, boxId: number, searchName: string, domain: string) {
  const fuzzyName = `%${searchName.replace(/%/g, '')}%`
  let rows: PrizeItemRow[] = []

  if (boxType === 1) {
    const res = await db.execute(sql`
      SELECT g.name, g.cover_pic, g.price, p.level
      FROM mh_boundless_prize p
      JOIN mh_goods g ON p.goods_id = g.goods_id
      WHERE p.boundless_id = ${boxId} AND g.name LIKE ${fuzzyName}
      LIMIT 10
    `)
    rows = res.rows as unknown as PrizeItemRow[]
  }
  else if (boxType === 2) {
    const normalRes = await db.execute(sql`
      SELECT g.name, g.cover_pic, g.price, p.level
      FROM mh_limited_prize p
      JOIN mh_goods g ON p.goods_id = g.goods_id
      WHERE p.limited_id = ${boxId} AND g.name LIKE ${fuzzyName}
    `)
    // PG 适配旧库 MySQL JSON_EXTRACT/JSON_CONTAINS：兼容 text/jsonb 列
    const specialRes = await db.execute(sql`
      SELECT g.name, g.cover_pic, g.price,
        CASE
          WHEN lb.first_data IS NOT NULL AND lb.first_data <> '' AND (lb.first_data::jsonb ->> 'goods_id') = g.goods_id::text THEN '首抽'
          WHEN lb.last_data IS NOT NULL AND lb.last_data <> '' AND (lb.last_data::jsonb ->> 'goods_id') = g.goods_id::text THEN '末位'
          WHEN lb.pressure_data IS NOT NULL AND lb.pressure_data <> '' AND (lb.pressure_data::jsonb ->> 'goods_id') = g.goods_id::text THEN '压力值'
          ELSE '全局奖品'
        END AS level
      FROM mh_goods g
      JOIN mh_limited_box lb ON (
        (lb.first_data IS NOT NULL AND lb.first_data <> '' AND (lb.first_data::jsonb ->> 'goods_id') = g.goods_id::text)
        OR (lb.last_data IS NOT NULL AND lb.last_data <> '' AND (lb.last_data::jsonb ->> 'goods_id') = g.goods_id::text)
        OR (lb.pressure_data IS NOT NULL AND lb.pressure_data <> '' AND (lb.pressure_data::jsonb ->> 'goods_id') = g.goods_id::text)
        OR (lb.global_data IS NOT NULL AND lb.global_data <> '' AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(lb.global_data::jsonb) elem WHERE (elem ->> 'goods_id') = g.goods_id::text
        ))
      )
      WHERE lb.limited_id = ${boxId} AND g.name LIKE ${fuzzyName}
      LIMIT 10
    `)
    rows = [...(normalRes.rows as unknown as PrizeItemRow[]), ...(specialRes.rows as unknown as PrizeItemRow[])]
  }
  else if (boxType === 3) {
    const res = await db.execute(sql`
      SELECT g.name, g.cover_pic, g.price, p.level
      FROM mh_stages_barrier_prize p
      JOIN mh_goods g ON p.goods_id = g.goods_id
      JOIN mh_stages_barrier sb ON p.stages_barrier_id = sb.stages_barrier_id
      WHERE sb.stages_id = ${boxId} AND g.name LIKE ${fuzzyName}
      LIMIT 10
    `)
    rows = res.rows as unknown as PrizeItemRow[]
  }
  else if (boxType === 4) {
    const res = await db.execute(sql`
      SELECT COALESCE(g.name, g2.name) AS name,
             COALESCE(g.cover_pic, g2.cover_pic) AS cover_pic,
             COALESCE(g.price, g2.price) AS price,
             CASE WHEN p.attr_type = 1 THEN p.level ELSE cbp.level END AS level
      FROM mh_casing_prize p
      LEFT JOIN mh_goods g ON (p.attr_type = 1 AND p.attr_value = g.goods_id)
      LEFT JOIN mh_casing_box cb ON (p.attr_type = 2 AND p.attr_value = cb.casing_box_id)
      LEFT JOIN mh_casing_box_prize cbp ON (p.attr_type = 2 AND cb.casing_box_id = cbp.casing_box_id)
      LEFT JOIN mh_goods g2 ON (p.attr_type = 2 AND cbp.goods_id = g2.goods_id)
      WHERE p.casing_id = ${boxId}
        AND (
          (p.attr_type = 1 AND g.name LIKE ${fuzzyName})
          OR (p.attr_type = 2 AND EXISTS (
            SELECT 1 FROM mh_casing_box_prize cbp2
            JOIN mh_goods g3 ON cbp2.goods_id = g3.goods_id
            WHERE cbp2.casing_box_id = p.attr_value AND g3.name LIKE ${fuzzyName}
          ))
        )
      LIMIT 10
    `)
    rows = res.rows as unknown as PrizeItemRow[]
  }

  return rows.map(item => ({
    ...item,
    cover_pic: getFullPath(item.cover_pic, domain),
    price: item.price !== undefined && item.price !== null ? fenToYuan(item.price) : 0,
  }))
}

export async function searchInPlayModes(page: number, pageSize: number, channel: number, vipLevel: number, name: string) {
  if (!name) {
    return { list: [], page, page_size: pageSize, total: 0, total_page: 0 }
  }

  const fuzzyName = `%${name}%`
  // 四大玩法联合搜索（无限、有限含特殊奖品、闯关、箱中箱），与 IndexServices::searchInPlayModes 一致
  const unionSql = sql`
    SELECT DISTINCT ON (b.boundless_id)
      b.boundless_id AS id, 1 AS box_type, '无限' AS type_name, 'boundless' AS type_code,
      b.name, b.cover_pic, b.price, b.weigh, b.create_time, b.discounts_rate
    FROM mh_boundless_prize p
    JOIN mh_goods g ON p.goods_id = g.goods_id
    JOIN mh_boundless b ON p.boundless_id = b.boundless_id
    WHERE g.name LIKE ${fuzzyName} AND b.is_release = 1 AND b.status = 0 AND b.vip_level <= ${vipLevel} AND (b.channel::int & ${channel}) > 0

    UNION

    SELECT DISTINCT ON (b.limited_id)
      b.limited_id AS id, 2 AS box_type, '有限' AS type_name, 'limited' AS type_code,
      b.name, b.cover_pic, b.price, b.weigh, b.create_time, b.discounts_rate
    FROM mh_limited_prize p
    JOIN mh_goods g ON p.goods_id = g.goods_id
    JOIN mh_limited b ON p.limited_id = b.limited_id
    WHERE g.name LIKE ${fuzzyName} AND b.is_release = 1 AND b.status = 0 AND b.vip_level <= ${vipLevel} AND (b.channel::int & ${channel}) > 0

    UNION

    SELECT DISTINCT ON (b.limited_id)
      b.limited_id AS id, 2 AS box_type, '有限' AS type_name, 'limited' AS type_code,
      b.name, b.cover_pic, b.price, b.weigh, b.create_time, b.discounts_rate
    FROM mh_goods g
    JOIN mh_limited_box lb ON (
      (lb.first_data IS NOT NULL AND lb.first_data <> '' AND (lb.first_data::jsonb ->> 'goods_id') = g.goods_id::text)
      OR (lb.last_data IS NOT NULL AND lb.last_data <> '' AND (lb.last_data::jsonb ->> 'goods_id') = g.goods_id::text)
      OR (lb.pressure_data IS NOT NULL AND lb.pressure_data <> '' AND (lb.pressure_data::jsonb ->> 'goods_id') = g.goods_id::text)
      OR (lb.global_data IS NOT NULL AND lb.global_data <> '' AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(lb.global_data::jsonb) elem WHERE (elem ->> 'goods_id') = g.goods_id::text
      ))
    )
    JOIN mh_limited b ON lb.limited_id = b.limited_id
    WHERE g.name LIKE ${fuzzyName} AND b.is_release = 1 AND b.status = 0 AND b.vip_level <= ${vipLevel} AND (b.channel::int & ${channel}) > 0

    UNION

    SELECT DISTINCT ON (s.stages_id)
      s.stages_id AS id, 3 AS box_type, '闯关' AS type_name, 'stages' AS type_code,
      s.name, s.cover_pic, s.price, s.weigh, s.create_time, 0 AS discounts_rate
    FROM mh_stages_barrier_prize p
    JOIN mh_goods g ON p.goods_id = g.goods_id
    JOIN mh_stages_barrier sb ON p.stages_barrier_id = sb.stages_barrier_id
    JOIN mh_stages s ON sb.stages_id = s.stages_id
    WHERE g.name LIKE ${fuzzyName} AND s.is_release = 1 AND s.status = 0 AND s.vip_level <= ${vipLevel} AND (s.channel::int & ${channel}) > 0

    UNION

    SELECT DISTINCT ON (b.casing_id)
      b.casing_id AS id, 4 AS box_type, '箱中箱' AS type_name, 'casing' AS type_code,
      b.name, b.cover_pic, b.price, b.weigh, b.create_time, b.discounts_rate
    FROM (
      SELECT p.casing_id FROM mh_casing_prize p JOIN mh_goods g ON p.attr_value = g.goods_id WHERE p.attr_type = 1 AND g.name LIKE ${fuzzyName}
      UNION
      SELECT p.casing_id FROM mh_casing_prize p
      JOIN mh_casing_box cb ON p.attr_value = cb.casing_box_id
      JOIN mh_casing_box_prize cbp ON cb.casing_box_id = cbp.casing_box_id
      JOIN mh_goods g ON cbp.goods_id = g.goods_id
      WHERE p.attr_type = 2 AND g.name LIKE ${fuzzyName}
    ) AS prize_search
    JOIN mh_casing b ON prize_search.casing_id = b.casing_id
    WHERE b.is_release = 1 AND b.status = 0 AND b.vip_level <= ${vipLevel} AND (b.channel::int & ${channel}) > 0
  `

  const countRes = await db.execute(sql`SELECT COUNT(*)::int AS total FROM (${unionSql}) AS t`)
  const total = Number((countRes.rows[0] as { total?: number } | undefined)?.total ?? 0)
  const totalPage = total > 0 ? Math.ceil(total / pageSize) : 0

  const offset = pageSize * (page - 1)
  const dataRes = await db.execute(sql`
    SELECT * FROM (${unionSql}) AS t
    ORDER BY weigh DESC, create_time DESC NULLS LAST
    LIMIT ${pageSize} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const rows = dataRes.rows as unknown as SearchRow[]
  const list = await Promise.all(rows.map(async (row) => {
    const priceYuan = fenToYuan(row.price)
    const discountsRate = Number(row.discounts_rate ?? 0)
    const realPrice = discountsRate > 0 && priceYuan > 1
      ? Number(Math.trunc((priceYuan * discountsRate) / 10))
      : priceYuan

    // 保留旧代码原逻辑：getBoxPrizeItems 第三个参数传入的是 row.name
    const prizeItems = await getBoxPrizeItems(Number(row.box_type), Number(row.id), row.name, domain)
    return {
      ...row,
      price: priceYuan,
      cover_pic: getFullPath(row.cover_pic, domain),
      real_price: realPrice,
      prize_items: prizeItems,
    }
  }))

  return { list, page, page_size: pageSize, total, total_page: totalPage }
}
