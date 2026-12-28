import { eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhBoundless } from '@/db/schema'
import { fenToYuan } from '@/lib/client/format'
import { getAllBoundlessListBase } from '@/lib/admin/boundless-list'
import {
  ACTION_STATUS_CLOUD_SEND,
  ACTION_STATUS_UPGRADE,
  BoundlessAdminError,
  COMMON_USER,
  FROM_BOUNDLESS_ID,
  IS_PAY_YES,
  IS_REFUND_NO,
  num,
  REWARD_TYPE_INTEGRAL,
  REWARD_TYPE_PERCENTAGE,
  SOURCE_BOX_ACTIVITY,
  SOURCE_POINTS_MALL,
} from '@/lib/admin/boundless-shared'

// 对齐 OrderModel::getOrderData（source=无限赏）
export async function getBoundlessStatistics(
  boundlessId: number,
  startTime: string,
  endTime: string,
) {
  const [row] = await db.select().from(mhBoundless).where(eq(mhBoundless.boundlessId, boundlessId)).limit(1)
  if (!row) throw new BoundlessAdminError('数据不存在')

  const timeWheres = []
  const boxActivityTimeWheres = []
  if (startTime) {
    timeWheres.push(sql`o.create_time >= ${startTime}::timestamptz`)
    boxActivityTimeWheres.push(sql`bar.create_time >= ${startTime}::timestamptz`)
  }
  if (endTime) {
    timeWheres.push(sql`o.create_time <= ${endTime}::timestamptz`)
    boxActivityTimeWheres.push(sql`bar.create_time <= ${endTime}::timestamptz`)
  }
  const timeSql = timeWheres.length ? sql`AND ${sql.join(timeWheres, sql` AND `)}` : sql``
  const boxTimeSql = boxActivityTimeWheres.length
    ? sql`AND ${sql.join(boxActivityTimeWheres, sql` AND `)}`
    : sql``

  const orderAgg = await db.execute(sql`
    SELECT
      COUNT(1)::int AS count,
      COALESCE(SUM(original_price), 0) AS total_original_price,
      COALESCE(SUM(price + integral + box_coin), 0) AS total_price,
      COALESCE(SUM(sum_cost_price), 0) AS sum_cost_price,
      COALESCE(SUM(sum_box_activity_goods_cost_price), 0) AS sum_box_activity_goods_cost_price,
      COALESCE(SUM(num), 0) AS num
    FROM (
      SELECT
        o.original_price,
        o.price,
        o.integral,
        o.box_coin,
        o.num,
        SUM(CASE
          WHEN pb.action_status = ${ACTION_STATUS_CLOUD_SEND} AND pb.source_id != ${SOURCE_BOX_ACTIVITY}
            THEN g.recovery_price
          WHEN pb.action_status != ${ACTION_STATUS_CLOUD_SEND} AND pb.source_id != ${SOURCE_BOX_ACTIVITY}
            THEN g.cost_price
          ELSE 0
        END) AS sum_cost_price,
        SUM(CASE
          WHEN pb.action_status = ${ACTION_STATUS_CLOUD_SEND} AND pb.source_id = ${SOURCE_BOX_ACTIVITY}
            THEN g.recovery_price
          WHEN pb.action_status != ${ACTION_STATUS_CLOUD_SEND} AND pb.source_id = ${SOURCE_BOX_ACTIVITY}
            THEN g.cost_price
          ELSE 0
        END) AS sum_box_activity_goods_cost_price
      FROM mh_order AS o
      LEFT JOIN mh_user AS u ON o.uid = u.uid
      LEFT JOIN mh_prize_bag AS pb ON pb.order_id = o.order_id
      LEFT JOIN mh_goods AS g ON pb.goods_id = g.goods_id
      WHERE o.master_id = ${boundlessId}
        AND o.is_pay = ${IS_PAY_YES}
        AND o.is_refund = ${IS_REFUND_NO}
        AND o.source_id = ${FROM_BOUNDLESS_ID}
        AND u.user_identity = ${COMMON_USER}
        AND pb.action_status != ${ACTION_STATUS_UPGRADE}
        AND pb.source_id != ${SOURCE_POINTS_MALL}
        ${timeSql}
      GROUP BY o.order_id, o.original_price, o.price, o.integral, o.box_coin, o.num
    ) AS t
  `)

  const res = (orderAgg.rows[0] ?? {}) as Record<string, unknown>

  const boxActRes = await db.execute(sql`
    SELECT COALESCE(SUM(bar.reward_value), 0) AS total
    FROM mh_box_activity AS ba
    LEFT JOIN mh_box_activity_record AS bar ON ba.box_activity_id = bar.box_activity_id
    LEFT JOIN mh_user AS u ON bar.uid = u.uid
    WHERE ba.box_type = ${FROM_BOUNDLESS_ID}
      AND bar.master_id = ${boundlessId}
      AND u.user_identity = ${COMMON_USER}
      AND bar.reward_type IN (${REWARD_TYPE_PERCENTAGE}, ${REWARD_TYPE_INTEGRAL})
      ${boxTimeSql}
  `)
  let totalBoxActivityIntegral = num((boxActRes.rows[0] as { total?: unknown })?.total)

  const totalPrice = fenToYuan(num(res.total_price))
  const totalCostPrice = fenToYuan(num(res.sum_cost_price))
  const totalOriginalPrice = fenToYuan(num(res.total_original_price))
  const totalBoxActivityGoodsCostPrice = fenToYuan(num(res.sum_box_activity_goods_cost_price))
  totalBoxActivityIntegral = fenToYuan(totalBoxActivityIntegral)
  const profit = Math.round((totalPrice - totalCostPrice - totalBoxActivityGoodsCostPrice - totalBoxActivityIntegral) * 100) / 100
  const originalProfit = Math.round((totalOriginalPrice - totalCostPrice - totalBoxActivityGoodsCostPrice - totalBoxActivityIntegral) * 100) / 100
  const originalProfitNotActivity = Math.round((totalOriginalPrice - totalCostPrice) * 100) / 100

  const buyUserRes = await db.execute(sql`
    SELECT COUNT(DISTINCT o.uid)::int AS buy_user_count
    FROM mh_order AS o
    LEFT JOIN mh_user AS u ON o.uid = u.uid
    WHERE o.master_id = ${boundlessId}
      AND o.is_pay = ${IS_PAY_YES}
      AND o.is_refund = ${IS_REFUND_NO}
      AND o.source_id = ${FROM_BOUNDLESS_ID}
      AND u.user_identity = ${COMMON_USER}
      ${timeSql}
  `)

  return {
    order_count: num(res.count),
    num: num(res.num),
    total_original_price: totalOriginalPrice,
    total_price: totalPrice,
    total_cost_price: totalCostPrice,
    total_box_activity_integral: totalBoxActivityIntegral,
    total_box_activity_goods_cost_price: totalBoxActivityGoodsCostPrice,
    profit,
    original_profit: originalProfit,
    original_profit_not_activity: originalProfitNotActivity,
    buy_user_count: num((buyUserRes.rows[0] as { buy_user_count?: unknown })?.buy_user_count),
  }
}

// 对齐 OrderModel::getAllOrderData + BoundlessModel::getAllBoundlessList
export async function getAllBoundlessStatistics(input: {
  page: number
  limit: number
  name: string
  isPresale: number | null
  startTime: string | null
  endTime: string | null
  categoryId: number
  goodsName: string
  minPrice: number
  maxPrice: number
}) {
  const data = await getAllBoundlessListBase(input)
  const masterIds = data.list.map((i) => i.boundless_id)
  if (masterIds.length === 0) {
    return {
      ...data,
      list: data.list.map((item) => ({
        ...item,
        order_count: 0,
        num: 0,
        total_price: 0,
        total_cost_price: 0,
        total_original_price: 0,
        total_box_activity_goods_cost_price: 0,
        total_box_activity_integral: 0,
        profit: 0,
        original_profit: 0,
        original_profit_not_activity: 0,
        buy_user_count: 0,
      })),
    }
  }

  const timeWheres = []
  const boxActivityTimeWheres = []
  if (input.startTime) {
    timeWheres.push(sql`o.create_time >= ${input.startTime}::timestamptz`)
    boxActivityTimeWheres.push(sql`bar.create_time >= ${input.startTime}::timestamptz`)
  }
  if (input.endTime) {
    timeWheres.push(sql`o.create_time <= ${input.endTime}::timestamptz`)
    boxActivityTimeWheres.push(sql`bar.create_time <= ${input.endTime}::timestamptz`)
  }
  const timeSql = timeWheres.length ? sql`AND ${sql.join(timeWheres, sql` AND `)}` : sql``
  const boxTimeSql = boxActivityTimeWheres.length
    ? sql`AND ${sql.join(boxActivityTimeWheres, sql` AND `)}`
    : sql``
  const idList = sql.join(masterIds.map((id) => sql`${id}`), sql`, `)

  const orderAgg = await db.execute(sql`
    SELECT
      master_id,
      COUNT(1)::int AS count,
      COALESCE(SUM(original_price), 0) AS total_original_price,
      COALESCE(SUM(price + integral + box_coin), 0) AS total_price,
      COALESCE(SUM(sum_cost_price), 0) AS total_cost_price,
      COALESCE(SUM(sum_box_activity_goods_cost_price), 0) AS sum_box_activity_goods_cost_price,
      COALESCE(SUM(num), 0) AS num
    FROM (
      SELECT
        o.master_id,
        o.original_price,
        o.price,
        o.integral,
        o.box_coin,
        o.num,
        SUM(CASE
          WHEN pb.action_status = ${ACTION_STATUS_CLOUD_SEND} AND pb.source_id != ${SOURCE_BOX_ACTIVITY}
            THEN g.recovery_price
          WHEN pb.action_status != ${ACTION_STATUS_CLOUD_SEND} AND pb.source_id != ${SOURCE_BOX_ACTIVITY}
            THEN g.cost_price
          ELSE 0
        END) AS sum_cost_price,
        SUM(CASE
          WHEN pb.action_status = ${ACTION_STATUS_CLOUD_SEND} AND pb.source_id = ${SOURCE_BOX_ACTIVITY}
            THEN g.recovery_price
          WHEN pb.action_status != ${ACTION_STATUS_CLOUD_SEND} AND pb.source_id = ${SOURCE_BOX_ACTIVITY}
            THEN g.cost_price
          ELSE 0
        END) AS sum_box_activity_goods_cost_price
      FROM mh_order AS o
      LEFT JOIN mh_user AS u ON o.uid = u.uid
      LEFT JOIN mh_prize_bag AS pb ON pb.order_id = o.order_id
      LEFT JOIN mh_goods AS g ON pb.goods_id = g.goods_id
      WHERE o.is_pay = ${IS_PAY_YES}
        AND o.is_refund = ${IS_REFUND_NO}
        AND o.source_id = ${FROM_BOUNDLESS_ID}
        AND u.user_identity = ${COMMON_USER}
        AND pb.action_status != ${ACTION_STATUS_UPGRADE}
        AND pb.source_id != ${SOURCE_POINTS_MALL}
        AND o.master_id IN (${idList})
        ${timeSql}
      GROUP BY o.order_id, o.master_id, o.original_price, o.price, o.integral, o.box_coin, o.num
    ) AS t
    GROUP BY master_id
  `)

  const resByMaster = new Map<number, Record<string, unknown>>()
  for (const row of orderAgg.rows as Array<Record<string, unknown>>) {
    resByMaster.set(num(row.master_id), row)
  }

  const buyUserAgg = await db.execute(sql`
    SELECT master_id, COUNT(1)::int AS count
    FROM (
      SELECT o.master_id, o.uid
      FROM mh_order AS o
      LEFT JOIN mh_user AS u ON o.uid = u.uid
      WHERE o.is_pay = ${IS_PAY_YES}
        AND o.is_refund = ${IS_REFUND_NO}
        AND o.source_id = ${FROM_BOUNDLESS_ID}
        AND u.user_identity = ${COMMON_USER}
        AND o.master_id IN (${idList})
        ${timeSql}
      GROUP BY o.uid, o.master_id
    ) AS t
    GROUP BY master_id
  `)
  const buyUserCounts = new Map<number, number>()
  for (const row of buyUserAgg.rows as Array<{ master_id: number, count: number }>) {
    buyUserCounts.set(num(row.master_id), num(row.count))
  }

  const boxActAgg = await db.execute(sql`
    SELECT bar.master_id, COALESCE(SUM(bar.reward_value), 0) AS reward_value
    FROM mh_box_activity AS ba
    LEFT JOIN mh_box_activity_record AS bar ON ba.box_activity_id = bar.box_activity_id
    LEFT JOIN mh_user AS u ON bar.uid = u.uid
    WHERE ba.box_type = ${FROM_BOUNDLESS_ID}
      AND u.user_identity = ${COMMON_USER}
      AND bar.master_id IN (${idList})
      AND bar.reward_type IN (${REWARD_TYPE_PERCENTAGE}, ${REWARD_TYPE_INTEGRAL})
      ${boxTimeSql}
    GROUP BY bar.master_id
  `)
  const boxActByMaster = new Map<number, number>()
  for (const row of boxActAgg.rows as Array<{ master_id: number, reward_value: number }>) {
    boxActByMaster.set(num(row.master_id), num(row.reward_value))
  }

  const list = data.list.map((item) => {
    const key = item.boundless_id
    const row = resByMaster.get(key)
    if (row) {
      const totalPrice = fenToYuan(num(row.total_price))
      const totalCostPrice = fenToYuan(num(row.total_cost_price))
      const totalOriginalPrice = fenToYuan(num(row.total_original_price))
      const totalBoxActivityGoodsCostPrice = fenToYuan(num(row.sum_box_activity_goods_cost_price))
      const totalBoxActivityIntegral = fenToYuan(boxActByMaster.get(key) ?? 0)
      return {
        ...item,
        order_count: num(row.count),
        num: num(row.num),
        total_price: totalPrice,
        total_cost_price: totalCostPrice,
        total_original_price: totalOriginalPrice,
        total_box_activity_goods_cost_price: totalBoxActivityGoodsCostPrice,
        total_box_activity_integral: totalBoxActivityIntegral,
        profit: Math.round((totalPrice - totalCostPrice - totalBoxActivityGoodsCostPrice - totalBoxActivityIntegral) * 100) / 100,
        original_profit: Math.round((totalOriginalPrice - totalCostPrice - totalBoxActivityGoodsCostPrice - totalBoxActivityIntegral) * 100) / 100,
        original_profit_not_activity: Math.round((totalOriginalPrice - totalCostPrice) * 100) / 100,
        buy_user_count: buyUserCounts.get(key) ?? 0,
      }
    }
    return {
      ...item,
      order_count: 0,
      num: 0,
      total_price: 0,
      total_cost_price: 0,
      total_original_price: 0,
      total_box_activity_goods_cost_price: 0,
      total_box_activity_integral: 0,
      profit: 0,
      original_profit: 0,
      original_profit_not_activity: 0,
      buy_user_count: 0,
    }
  })

  return { ...data, list }
}
