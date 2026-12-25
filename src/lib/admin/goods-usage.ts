import { sql } from 'drizzle-orm'
import { db } from '@/db'

const REWARD_TYPE_GOODS = 1
const MONOPOLY_REWARD_TYPE_GOODS = 5 // MonopolyGridConfig::REWARD_TYPE_GOODS
const BOX_ACTIVITY_REWARD_TYPE_GOODS = 3
const BOX_ACTIVITY_REWARD_TYPE_GUARANTEE = 5
const BOX_TYPE_BOUNDLESS = 1
const BOX_TYPE_STAGES = 5
const CASING_ATTR_TYPE_GOODS = 1
const CASING_ATTR_TYPE_BOX = 2
const STATUS_NORMAL = 0

export type UsagePage = {
  total: number
  page: number
  limit: number
  list: Record<string, unknown>[]
}

function num(v: unknown): number {
  return Number(v ?? 0)
}

function normalizePage(page: number, limit: number) {
  const p = page > 0 ? page : 1
  const l = limit > 0 ? limit : 20
  return { page: p, limit: l, offset: (p - 1) * l }
}

async function paginateRaw(
  countSql: ReturnType<typeof sql>,
  listSql: ReturnType<typeof sql>,
  page: number,
  limit: number,
): Promise<UsagePage> {
  const { page: p, limit: l } = normalizePage(page, limit)
  const countRows = await db.execute(countSql)
  const total = num((countRows.rows[0] as { total?: unknown } | undefined)?.total)
  const listRows = await db.execute(listSql)
  const list = listRows.rows.map((raw) => {
    const r = raw as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(r)) {
      out[k] = typeof v === 'bigint' ? Number(v) : v
    }
    return out
  })
  return { total, page: p, limit: l, list }
}

// 对齐 GoodsModel::getUsageConditionGameplay（MySQL JSON → PG jsonb）
export async function usageConditionGameplay(page: number, limit: number, goodsId: number): Promise<UsagePage> {
  const { page: p, limit: l, offset } = normalizePage(page, limit)
  const base = sql`
    SELECT id, play_name, type FROM (
      SELECT DISTINCT
        lp.limited_id AS id,
        lpl.name AS play_name,
        '一番赏' AS type
      FROM mh_limited_prize AS lp
      JOIN mh_limited AS lpl ON lp.limited_id = lpl.limited_id AND lpl.status = ${STATUS_NORMAL}
      WHERE lp.goods_id = ${goodsId} OR lp.limited_id IN (
        SELECT lbox.limited_id FROM mh_limited_box AS lbox
        WHERE
          (lbox.first_data IS NOT NULL AND lbox.first_data <> '' AND (lbox.first_data::jsonb ->> 'goods_id') = ${String(goodsId)})
          OR (lbox.last_data IS NOT NULL AND lbox.last_data <> '' AND (lbox.last_data::jsonb ->> 'goods_id') = ${String(goodsId)})
          OR (lbox.pressure_data IS NOT NULL AND lbox.pressure_data <> '' AND (lbox.pressure_data::jsonb ->> 'goods_id') = ${String(goodsId)})
          OR (lbox.global_data IS NOT NULL AND lbox.global_data <> '' AND EXISTS (
            SELECT 1 FROM jsonb_array_elements(lbox.global_data::jsonb) elem
            WHERE (elem ->> 'goods_id') = ${String(goodsId)}
          ))
      )
      UNION ALL
      SELECT up.boundless_id, upl.name, '无限赏'
      FROM mh_goods AS g
      INNER JOIN mh_boundless_prize AS up ON g.goods_id = up.goods_id AND up.status = ${STATUS_NORMAL}
      INNER JOIN mh_boundless AS upl ON up.boundless_id = upl.boundless_id AND upl.status = ${STATUS_NORMAL}
      WHERE g.goods_id = ${goodsId}
      UNION ALL
      SELECT dp.diy_id, 'DIY赏', 'DIY赏'
      FROM mh_goods AS g
      INNER JOIN mh_diy AS dp ON g.goods_id = dp.goods_id AND dp.status = ${STATUS_NORMAL}
      WHERE g.goods_id = ${goodsId}
      UNION ALL
      SELECT cpl.stages_id, cpl.name, '闯关赏'
      FROM mh_goods AS g
      INNER JOIN mh_stages_barrier_prize AS cp ON g.goods_id = cp.goods_id AND cp.status = ${STATUS_NORMAL}
      INNER JOIN mh_stages_barrier AS cpp ON cpp.stages_barrier_id = cp.stages_barrier_id AND cp.status = ${STATUS_NORMAL}
      INNER JOIN mh_stages AS cpl ON cpp.stages_id = cpl.stages_id AND cpl.status = ${STATUS_NORMAL}
      WHERE g.goods_id = ${goodsId}
      UNION ALL
      SELECT bpl.casing_id, bpl.name, '盒子赏'
      FROM mh_goods AS g
      INNER JOIN mh_casing_prize AS bp ON g.goods_id = bp.attr_value AND bp.status = ${STATUS_NORMAL}
      INNER JOIN mh_casing AS bpl ON bp.casing_id = bpl.casing_id AND bpl.status = ${STATUS_NORMAL}
      WHERE g.goods_id = ${goodsId} AND bp.attr_type = ${CASING_ATTR_TYPE_GOODS}
      UNION ALL
      SELECT bpl.casing_id, bpl.name, '盒子赏'
      FROM mh_goods AS g
      INNER JOIN mh_casing_box_prize AS bp ON g.goods_id = bp.goods_id AND bp.status = ${STATUS_NORMAL}
      INNER JOIN mh_casing_box AS cb ON bp.casing_box_id = cb.casing_box_id AND cb.status = ${STATUS_NORMAL}
      INNER JOIN mh_casing_prize AS bp1 ON cb.casing_box_id = bp1.attr_value AND bp1.status = ${STATUS_NORMAL} AND bp1.attr_type = ${CASING_ATTR_TYPE_BOX}
      INNER JOIN mh_casing AS bpl ON bp1.casing_id = bpl.casing_id AND bpl.status = ${STATUS_NORMAL}
      WHERE g.goods_id = ${goodsId}
      UNION ALL
      SELECT mgk.goldenkey_id, mgk.name, '钥匙赏'
      FROM mh_goods AS g
      INNER JOIN mh_goldenkey_prize AS mgkp ON g.goods_id = mgkp.goods_id AND mgkp.status = ${STATUS_NORMAL}
      INNER JOIN mh_goldenkey AS mgk ON mgkp.goldenkey_id = mgk.goldenkey_id AND mgk.status = ${STATUS_NORMAL}
      WHERE g.goods_id = ${goodsId}
      UNION ALL
      SELECT mk.king_id, mk.name, '魔王赏'
      FROM mh_goods AS g
      INNER JOIN mh_king_prize AS mkp ON g.goods_id = mkp.goods_id AND mkp.status = ${STATUS_NORMAL}
      INNER JOIN mh_king AS mk ON mkp.king_id = mk.king_id AND mk.status = ${STATUS_NORMAL}
      WHERE g.goods_id = ${goodsId}
      UNION ALL
      SELECT mt.touch_id, mt.name, '对对碰'
      FROM mh_goods AS g
      INNER JOIN mh_touch_prize AS mtp ON g.goods_id = mtp.goods_id AND mtp.status = ${STATUS_NORMAL}
      INNER JOIN mh_touch AS mt ON mtp.touch_id = mt.touch_id AND mt.status = ${STATUS_NORMAL}
      WHERE g.goods_id = ${goodsId}
      UNION ALL
      SELECT bad.master_id, b.name, '无限赏'
      FROM mh_box_activity_reward AS bar
      INNER JOIN mh_box_activity ba ON ba.box_activity_id = bar.box_activity_id AND ba.status = ${STATUS_NORMAL}
      INNER JOIN mh_box_activity_bind bad ON bad.box_activity_id = bar.box_activity_id AND bad.status = ${STATUS_NORMAL}
      INNER JOIN mh_boundless b ON b.boundless_id = bad.master_id
      WHERE ba.reward_type IN (${BOX_ACTIVITY_REWARD_TYPE_GOODS}, ${BOX_ACTIVITY_REWARD_TYPE_GUARANTEE})
        AND ba.box_type = ${BOX_TYPE_BOUNDLESS}
        AND bar.status = ${STATUS_NORMAL}
        AND bar.reward_value = ${goodsId}
      UNION ALL
      SELECT bad.master_id, s.name, '闯关赏'
      FROM mh_box_activity_reward AS bar
      INNER JOIN mh_box_activity ba ON ba.box_activity_id = bar.box_activity_id AND ba.status = ${STATUS_NORMAL}
      INNER JOIN mh_box_activity_bind bad ON bad.box_activity_id = bar.box_activity_id AND bad.status = ${STATUS_NORMAL}
      INNER JOIN mh_stages s ON s.stages_id = bad.master_id
      WHERE ba.reward_type IN (${BOX_ACTIVITY_REWARD_TYPE_GOODS}, ${BOX_ACTIVITY_REWARD_TYPE_GUARANTEE})
        AND ba.box_type = ${BOX_TYPE_STAGES}
        AND bar.status = ${STATUS_NORMAL}
        AND bar.reward_value = ${goodsId}
    ) AS combined_play_types
    GROUP BY id, play_name, type
  `

  return paginateRaw(
    sql`SELECT COUNT(*)::int AS total FROM (${base}) AS t`,
    sql`SELECT * FROM (${base}) AS t ORDER BY id ASC LIMIT ${l} OFFSET ${offset}`,
    p,
    l,
  )
}

// 对齐 GoodsModel::getUsageConditionMall
export async function usageConditionMall(page: number, limit: number, goodsId: number): Promise<UsagePage> {
  const { page: p, limit: l, offset } = normalizePage(page, limit)
  const base = sql`
    SELECT id, name, type FROM (
      SELECT m.mall_id AS id, g.name, '官方' AS type
      FROM mh_mall AS m
      JOIN mh_goods AS g ON m.goods_id = g.goods_id
      WHERE m.status = ${STATUS_NORMAL} AND m.goods_id = ${goodsId}
      UNION ALL
      SELECT w.mall_wish_id AS id, g.name, '许愿' AS type
      FROM mh_mall_wish AS w
      JOIN mh_goods AS g ON w.goods_id = g.goods_id
      WHERE w.status = ${STATUS_NORMAL} AND w.goods_id = ${goodsId}
    ) AS combined_mall_wish
  `
  return paginateRaw(
    sql`SELECT COUNT(*)::int AS total FROM (${base}) AS t`,
    sql`SELECT * FROM (${base}) AS t ORDER BY id ASC LIMIT ${l} OFFSET ${offset}`,
    p,
    l,
  )
}

// 对齐 GoodsModel::getUsageConditionRoll
export async function usageConditionRoll(page: number, limit: number, goodsId: number): Promise<UsagePage> {
  const { page: p, limit: l, offset } = normalizePage(page, limit)
  const base = sql`
    SELECT
      rp.roll_prize_id AS id,
      r.title AS roll_name,
      CASE WHEN r.is_official = 1 THEN '官方' ELSE '用户' END AS type
    FROM mh_roll_prize AS rp
    JOIN mh_roll AS r ON rp.roll_id = r.roll_id
    WHERE rp.attr_value = ${goodsId} AND rp.attr_type = 1 AND r.status = ${STATUS_NORMAL}
  `
  return paginateRaw(
    sql`SELECT COUNT(*)::int AS total FROM (${base}) AS t`,
    sql`SELECT * FROM (${base}) AS t ORDER BY id ASC LIMIT ${l} OFFSET ${offset}`,
    p,
    l,
  )
}

// 对齐 GoodsModel::getUsageConditionVip
export async function usageConditionVip(page: number, limit: number, goodsId: number): Promise<UsagePage> {
  const { page: p, limit: l, offset } = normalizePage(page, limit)
  return paginateRaw(
    sql`
      SELECT COUNT(*)::int AS total
      FROM mh_vip_level_reward
      WHERE reward_type = ${REWARD_TYPE_GOODS}
        AND reward_value = ${goodsId}
        AND status = ${STATUS_NORMAL}
    `,
    sql`
      SELECT vip_level
      FROM mh_vip_level_reward
      WHERE reward_type = ${REWARD_TYPE_GOODS}
        AND reward_value = ${goodsId}
        AND status = ${STATUS_NORMAL}
      ORDER BY vip_level_reward_id ASC
      LIMIT ${l} OFFSET ${offset}
    `,
    p,
    l,
  )
}

// 对齐 GoodsModel::usageConditionTask
export async function usageConditionTask(page: number, limit: number, goodsId: number): Promise<UsagePage> {
  const { page: p, limit: l, offset } = normalizePage(page, limit)
  return paginateRaw(
    sql`
      SELECT COUNT(*)::int AS total
      FROM mh_task_reward AS tr
      LEFT JOIN mh_task AS t ON t.task_id = tr.task_id
      WHERE tr.reward_type = ${REWARD_TYPE_GOODS}
        AND tr.reward_value = ${goodsId}
        AND tr.status = ${STATUS_NORMAL}
        AND t.status = ${STATUS_NORMAL}
    `,
    sql`
      SELECT t.task_id, t.name
      FROM mh_task_reward AS tr
      LEFT JOIN mh_task AS t ON t.task_id = tr.task_id
      WHERE tr.reward_type = ${REWARD_TYPE_GOODS}
        AND tr.reward_value = ${goodsId}
        AND tr.status = ${STATUS_NORMAL}
        AND t.status = ${STATUS_NORMAL}
      ORDER BY t.task_id ASC
      LIMIT ${l} OFFSET ${offset}
    `,
    p,
    l,
  )
}

// 对齐 MonopolyModel::usageConditionMonopoly
export async function usageConditionMonopoly(page: number, limit: number, goodsId: number): Promise<UsagePage> {
  const { page: p, limit: l, offset } = normalizePage(page, limit)
  return paginateRaw(
    sql`
      SELECT COUNT(*)::int AS total
      FROM mh_monopoly_grid_config AS mc
      LEFT JOIN mh_monopoly AS m ON m.monopoly_id = mc.monopoly_id
      WHERE mc.type = ${MONOPOLY_REWARD_TYPE_GOODS}
        AND mc.value = ${goodsId}
        AND m.status = ${STATUS_NORMAL}
        AND mc.status = ${STATUS_NORMAL}
    `,
    sql`
      SELECT m.monopoly_id, m.title
      FROM mh_monopoly_grid_config AS mc
      LEFT JOIN mh_monopoly AS m ON m.monopoly_id = mc.monopoly_id
      WHERE mc.type = ${MONOPOLY_REWARD_TYPE_GOODS}
        AND mc.value = ${goodsId}
        AND m.status = ${STATUS_NORMAL}
        AND mc.status = ${STATUS_NORMAL}
      ORDER BY m.monopoly_id ASC
      LIMIT ${l} OFFSET ${offset}
    `,
    p,
    l,
  )
}

// 对齐 GoodsModel::usageConditionBox
export async function usageConditionBox(page: number, limit: number, goodsId: number): Promise<UsagePage> {
  const { page: p, limit: l, offset } = normalizePage(page, limit)
  return paginateRaw(
    sql`
      SELECT COUNT(*)::int AS total
      FROM mh_goods_box_prize AS gbp
      LEFT JOIN mh_goods AS g ON gbp.goods_box_id = g.goods_id
      WHERE gbp.goods_id = ${goodsId}
        AND gbp.status = ${STATUS_NORMAL}
        AND g.status = ${STATUS_NORMAL}
    `,
    sql`
      SELECT g.goods_id, g.name
      FROM mh_goods_box_prize AS gbp
      LEFT JOIN mh_goods AS g ON gbp.goods_box_id = g.goods_id
      WHERE gbp.goods_id = ${goodsId}
        AND gbp.status = ${STATUS_NORMAL}
        AND g.status = ${STATUS_NORMAL}
      ORDER BY g.goods_id ASC
      LIMIT ${l} OFFSET ${offset}
    `,
    p,
    l,
  )
}

// 对齐 GoodsModel::usageConditionExhibition
export async function usageConditionExhibition(page: number, limit: number, goodsId: number): Promise<UsagePage> {
  const { page: p, limit: l, offset } = normalizePage(page, limit)
  const base = sql`
    SELECT exhibition_id, name FROM (
      SELECT e.exhibition_id, e.name
      FROM mh_exhibition_reward AS er
      LEFT JOIN mh_exhibition AS e ON e.exhibition_id = er.exhibition_id
      WHERE er.reward_type = ${REWARD_TYPE_GOODS}
        AND er.reward_value = ${goodsId}
        AND er.status = ${STATUS_NORMAL}
        AND e.status = ${STATUS_NORMAL}
      UNION
      SELECT e.exhibition_id, e.name
      FROM mh_exhibition_goods AS eg
      LEFT JOIN mh_exhibition AS e ON e.exhibition_id = eg.exhibition_id
      WHERE eg.goods_id = ${goodsId}
        AND eg.status = ${STATUS_NORMAL}
        AND e.status = ${STATUS_NORMAL}
    ) AS merged
  `
  return paginateRaw(
    sql`SELECT COUNT(*)::int AS total FROM (${base}) AS t`,
    sql`SELECT * FROM (${base}) AS t ORDER BY exhibition_id ASC LIMIT ${l} OFFSET ${offset}`,
    p,
    l,
  )
}

// 对齐 GoodsModel::usageConditionWishExhibition
export async function usageConditionWishExhibition(page: number, limit: number, goodsId: number): Promise<UsagePage> {
  const { page: p, limit: l, offset } = normalizePage(page, limit)
  return paginateRaw(
    sql`
      SELECT COUNT(*)::int AS total
      FROM mh_wish_exhibition_reward AS wer
      LEFT JOIN mh_wish_exhibition AS we ON we.wish_exhibition_id = wer.wish_exhibition_id
      WHERE wer.reward_type = ${REWARD_TYPE_GOODS}
        AND wer.reward_value = ${goodsId}
        AND wer.status = ${STATUS_NORMAL}
        AND we.status = ${STATUS_NORMAL}
    `,
    sql`
      SELECT we.wish_exhibition_id, we.name
      FROM mh_wish_exhibition_reward AS wer
      LEFT JOIN mh_wish_exhibition AS we ON we.wish_exhibition_id = wer.wish_exhibition_id
      WHERE wer.reward_type = ${REWARD_TYPE_GOODS}
        AND wer.reward_value = ${goodsId}
        AND wer.status = ${STATUS_NORMAL}
        AND we.status = ${STATUS_NORMAL}
      ORDER BY wer.wish_exhibition_reward_id DESC
      LIMIT ${l} OFFSET ${offset}
    `,
    p,
    l,
  )
}
