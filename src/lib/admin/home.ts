import { sql } from 'drizzle-orm'
import { db } from '@/db'
import { getHongKongDateString } from '@/lib/common/hong-kong-time'
import { getLossPrice } from '@/lib/admin/home-loss'
import {
  APP_TZ,
  BAG_ACTION,
  COMMON_USER,
  IS_FAILED_NO,
  IS_PAY_YES,
  NOT_RECEIVE,
  NOT_SEND,
  ORDER_SOURCE,
  ORDER_SOURCE_KEYS,
  RECHARGE_SOURCE_TOPUP,
  STATUS_NORMAL,
  type OrderSourceKey,
} from '@/lib/admin/constants'

function num(v: unknown): number {
  return Number(v ?? 0)
}

function dateKey(v: unknown): string {
  if (v instanceof Date) {
    return getHongKongDateString(v)
  }
  return String(v ?? '').slice(0, 10)
}

export function getDateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = []
  let cur = startDate.slice(0, 10)
  const end = endDate.slice(0, 10)
  while (cur <= end) {
    dates.push(cur)
    const next = new Date(`${cur}T00:00:00+08:00`)
    next.setDate(next.getDate() + 1)
    cur = getHongKongDateString(next)
  }
  return dates
}

export function isValidYmd(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
}

export type TopData = {
  register_count: number
  vip_count: number
  bag_value: number
  market_bag_value: number
  pending_sale_price: number
  account_balance: number
  soul_coins: number
  box_coin: number
  coupon_num: number
  send_order_num: number
  send_order_bag_price: number
}

export async function fetchTopData(): Promise<TopData> {
  const nowUnix = Math.floor(Date.now() / 1000)
  const bagStatuses = sql.join(
    [
      BAG_ACTION.normal,
      BAG_ACTION.lock,
      BAG_ACTION.unbox,
      BAG_ACTION.goodsBox,
      BAG_ACTION.market,
      BAG_ACTION.pending,
    ].map(id => sql`${id}`),
    sql`, `,
  )
  const bagValueStatuses = sql.join(
    [BAG_ACTION.normal, BAG_ACTION.lock, BAG_ACTION.unbox, BAG_ACTION.goodsBox].map(id => sql`${id}`),
    sql`, `,
  )

  const [usersRows, vipRows, prizeBagRows, couponRows, shippingRows] = await Promise.all([
    db.execute(sql`
      SELECT COUNT(uid)::bigint AS register_count,
        COALESCE(SUM(integral), 0)::bigint AS account_balance,
        COALESCE(SUM(soul_coins), 0)::bigint AS soul_coins,
        COALESCE(SUM(box_coin), 0)::bigint AS box_coin
      FROM mh_user
      WHERE user_identity = ${COMMON_USER}
    `),
    db.execute(sql`
      SELECT COUNT(uid)::bigint AS vip_count
      FROM mh_user
      WHERE vip_level > 0
        AND status = ${STATUS_NORMAL}
        AND user_identity = ${COMMON_USER}
    `),
    db.execute(sql`
      SELECT
        COALESCE(SUM(CASE WHEN mpb.action_status IN (${bagValueStatuses}) THEN mg.cost_price ELSE 0 END), 0)::bigint AS bag_value,
        COALESCE(SUM(CASE WHEN mpb.action_status = ${BAG_ACTION.market} THEN mg.cost_price ELSE 0 END), 0)::bigint AS market_bag_value,
        COALESCE(SUM(CASE WHEN mpb.action_status = ${BAG_ACTION.pending} THEN mg.cost_price ELSE 0 END), 0)::bigint AS pending_sale_price
      FROM mh_prize_bag AS mpb
      LEFT JOIN mh_user AS mu ON mpb.uid = mu.uid
      LEFT JOIN mh_goods AS mg ON mpb.goods_id = mg.goods_id
      WHERE mu.user_identity = ${COMMON_USER}
        AND mpb.action_status IN (${bagStatuses})
    `),
    db.execute(sql`
      SELECT COUNT(user_coupon_id)::bigint AS coupon_num
      FROM mh_user_coupons AS muc
      LEFT JOIN mh_coupon AS mc ON muc.coupon_id = mc.coupon_id
      LEFT JOIN mh_user AS mu ON muc.uid = mu.uid
      WHERE mc.status = ${STATUS_NORMAL}
        AND muc.status = ${STATUS_NORMAL}
        AND mu.user_identity = ${COMMON_USER}
        AND muc.expire_time > ${nowUnix}
    `),
    // 对齐 ShippingOrderGoodsModel::getShippingOrderPrice：先按发货单聚合，再 count/sum
    db.execute(sql`
      SELECT COUNT(*)::bigint AS total,
        COALESCE(SUM(cost_price), 0)::bigint AS sum_price
      FROM (
        SELECT sog.shipping_order_id,
          COALESCE(SUM(sog.num * g.cost_price), 0) AS cost_price
        FROM mh_shipping_order_goods AS sog
        LEFT JOIN mh_user AS u ON sog.uid = u.uid
        LEFT JOIN mh_shipping_order AS so ON sog.shipping_order_id = so.shipping_order_id
        LEFT JOIN mh_goods AS g ON g.goods_id = sog.goods_id
        WHERE so.is_pay = ${IS_PAY_YES}
          AND so.is_failed = ${IS_FAILED_NO}
          AND so.status = ${STATUS_NORMAL}
          AND sog.status = ${STATUS_NORMAL}
          AND sog.is_send = ${NOT_SEND}
          AND sog.is_receive = ${NOT_RECEIVE}
          AND u.user_identity = ${COMMON_USER}
        GROUP BY sog.shipping_order_id
      ) AS t
    `),
  ])

  const users = usersRows.rows[0] as Record<string, unknown> | undefined
  const vip = vipRows.rows[0] as Record<string, unknown> | undefined
  const prizeBag = prizeBagRows.rows[0] as Record<string, unknown> | undefined
  const coupon = couponRows.rows[0] as Record<string, unknown> | undefined
  const shipping = shippingRows.rows[0] as Record<string, unknown> | undefined

  return {
    register_count: num(users?.register_count),
    vip_count: num(vip?.vip_count),
    bag_value: num(prizeBag?.bag_value),
    market_bag_value: num(prizeBag?.market_bag_value),
    pending_sale_price: num(prizeBag?.pending_sale_price),
    account_balance: num(users?.account_balance),
    soul_coins: num(users?.soul_coins),
    box_coin: num(users?.box_coin),
    coupon_num: num(coupon?.coupon_num),
    send_order_num: num(shipping?.total),
    send_order_bag_price: num(shipping?.sum_price),
  }
}

export type OrderStatItem = {
  order_count: number
  price: number
  integral: number
  box_coin: number
}

export type OrderData = Record<OrderSourceKey, OrderStatItem>

export async function fetchOrderData(startDate: string, endDate: string): Promise<OrderData> {
  const startTs = `${startDate} 00:00:00+08:00`
  const endTs = `${endDate} 23:59:59+08:00`
  const empty: OrderStatItem = { order_count: 0, price: 0, integral: 0, box_coin: 0 }
  const data = {} as OrderData
  for (const key of ORDER_SOURCE_KEYS) {
    data[key] = { ...empty }
  }

  const rows = await db.execute(sql`
    SELECT COUNT(mo.order_id)::bigint AS order_count,
      mo.source_id,
      COALESCE(SUM(mo.price), 0)::bigint AS sum_price,
      COALESCE(SUM(mo.integral), 0)::bigint AS sum_integral,
      COALESCE(SUM(mo.box_coin), 0)::bigint AS sum_box_coin
    FROM mh_order AS mo
    LEFT JOIN mh_user AS mu ON mu.uid = mo.uid
    WHERE mo.create_time >= ${startTs}::timestamptz
      AND mo.create_time <= ${endTs}::timestamptz
      AND mo.is_pay = ${IS_PAY_YES}
      AND mu.user_identity = ${COMMON_USER}
    GROUP BY mo.source_id
  `)

  const bySource: Record<number, Record<string, unknown>> = {}
  for (const row of rows.rows as Array<Record<string, unknown>>) {
    bySource[num(row.source_id)] = row
  }

  const sourceToKey = Object.entries(ORDER_SOURCE) as Array<[OrderSourceKey, number]>
  for (const [key, sourceId] of sourceToKey) {
    const row = bySource[sourceId]
    if (!row) continue
    data[key] = {
      order_count: num(row.order_count),
      price: num(row.sum_price),
      integral: num(row.sum_integral),
      box_coin: num(row.sum_box_coin),
    }
  }
  return data
}

export type NewUserItem = { date: string, newUser: number }

export async function fetchNewUsers(startDate: string, endDate: string): Promise<NewUserItem[]> {
  const dates = getDateRange(startDate, endDate)
  const result: NewUserItem[] = []
  for (const value of dates) {
    const startTs = `${value} 00:00:00+08:00`
    const endTs = `${value} 23:59:59+08:00`
    const rows = await db.execute(sql`
      SELECT COUNT(*)::bigint AS new_user
      FROM mh_user
      WHERE create_time >= ${startTs}::timestamptz
        AND create_time <= ${endTs}::timestamptz
        AND user_identity = ${COMMON_USER}
    `)
    const row = rows.rows[0] as { new_user: unknown } | undefined
    result.push({ date: value, newUser: num(row?.new_user) })
  }
  return result
}

export type AllOrderItem = {
  date: string
  recharge_integral: number
  sum_price: number
  sum_integral: number
  sum_box_coin: number
  sum_game_coin: number
  sum_profit: number
}

export async function fetchAllOrderData(startDate: string, endDate: string): Promise<AllOrderItem[]> {
  const startDay = startDate.slice(0, 10)
  const endDay = endDate.slice(0, 10)
  const startTs = `${startDay} 00:00:00+08:00` // 对齐旧 MySQL 日期串按日起点
  const endTs = `${endDay} 23:59:59+08:00`
  const dates = getDateRange(startDay, endDay)
  const tz = APP_TZ
  const mallSource = ORDER_SOURCE.mall

  const [orderRows, rocketRows, rechargeRows, lossList] = await Promise.all([
    db.execute(sql`
      SELECT (mo.create_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(SUM(mo.price), 0)::bigint AS sum_price,
        COALESCE(SUM(mo.integral), 0)::bigint AS sum_integral,
        COALESCE(SUM(mo.box_coin), 0)::bigint AS sum_box_coin
      FROM mh_order AS mo
      LEFT JOIN mh_user AS mu ON mu.uid = mo.uid
      WHERE mo.create_time >= ${startTs}::timestamptz
        AND mo.create_time <= ${endTs}::timestamptz
        AND mo.is_pay = ${IS_PAY_YES}
        AND mo.source_id != ${mallSource}
        AND mu.user_identity = ${COMMON_USER}
      GROUP BY 1
      ORDER BY date
    `),
    db.execute(sql`
      SELECT (mro.create_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(SUM(mro.bet_amount), 0)::bigint AS sum_game_coin
      FROM mh_rocket_order AS mro
      LEFT JOIN mh_user AS mu ON mu.uid = mro.uid
      WHERE mro.create_time >= ${startTs}::timestamptz
        AND mro.create_time <= ${endTs}::timestamptz
        AND mu.user_identity = ${COMMON_USER}
      GROUP BY 1
      ORDER BY date
    `),
    db.execute(sql`
      SELECT (pay_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(SUM(price), 0)::bigint AS recharge_integral
      FROM mh_user_recharge_order AS uro
      LEFT JOIN mh_user AS u ON u.uid = uro.uid
      WHERE pay_time >= ${startTs}::timestamptz
        AND pay_time <= ${endTs}::timestamptz
        AND is_pay = ${IS_PAY_YES}
        AND u.user_identity = ${COMMON_USER}
        AND source_id = ${RECHARGE_SOURCE_TOPUP}
      GROUP BY 1
      ORDER BY date
    `),
    getLossPrice(dates),
  ])

  const orderByDate: Record<string, Record<string, unknown>> = {}
  for (const row of orderRows.rows as Array<Record<string, unknown>>) {
    orderByDate[dateKey(row.date)] = row
  }
  const rocketByDate: Record<string, number> = {}
  for (const row of rocketRows.rows as Array<Record<string, unknown>>) {
    rocketByDate[dateKey(row.date)] = num(row.sum_game_coin)
  }
  const rechargeByDate: Record<string, number> = {}
  for (const row of rechargeRows.rows as Array<Record<string, unknown>>) {
    rechargeByDate[dateKey(row.date)] = num(row.recharge_integral)
  }

  const data: AllOrderItem[] = []
  for (const key of dates) {
    const loss = lossList[key] ?? 0
    const order = orderByDate[key]
    const sumGameCoin = rocketByDate[key] ?? 0
    if (!order) {
      data.push({
        date: key,
        recharge_integral: rechargeByDate[key] ?? 0,
        sum_price: 0,
        sum_integral: 0,
        sum_box_coin: 0,
        sum_game_coin: sumGameCoin,
        sum_profit: 0 - loss,
      })
    } else {
      const sumPrice = num(order.sum_price)
      const sumIntegral = num(order.sum_integral)
      const sumBoxCoin = num(order.sum_box_coin)
      data.push({
        date: key,
        recharge_integral: rechargeByDate[key] ?? 0,
        sum_price: sumPrice,
        sum_integral: sumIntegral,
        sum_box_coin: sumBoxCoin,
        sum_game_coin: sumGameCoin,
        sum_profit: sumPrice + sumIntegral + sumBoxCoin - loss,
      })
    }
  }
  return data
}

export type BalanceListResult = {
  total: number
  page: number
  limit: number
  list: Array<{
    date: string
    sum_integral: number
    sum_box_coin: number
    sum_game_coin: number
    sum_soul_coins: number
    sum_bag_price: number
    sum_send_order_bag_price: number
  }>
}

export async function fetchBalanceList(page: number, limit: number, date?: string): Promise<BalanceListResult> {
  const offset = (page - 1) * limit
  const whereSql = date ? sql`WHERE date = ${date}::date` : sql``

  const [countRows, listRows] = await Promise.all([
    db.execute(sql`
      SELECT COUNT(*)::bigint AS total
      FROM mh_daily_statistics_balance
      ${whereSql}
    `),
    db.execute(sql`
      SELECT date::text AS date,
        sum_integral, sum_box_coin, sum_game_coin, sum_soul_coins,
        sum_bag_price, sum_send_order_bag_price
      FROM mh_daily_statistics_balance
      ${whereSql}
      ORDER BY date DESC
      LIMIT ${limit} OFFSET ${offset}
    `),
  ])

  const total = num((countRows.rows[0] as { total: unknown } | undefined)?.total)
  const list = (listRows.rows as Array<Record<string, unknown>>).map(row => ({
    date: dateKey(row.date),
    sum_integral: num(row.sum_integral),
    sum_box_coin: num(row.sum_box_coin),
    sum_game_coin: num(row.sum_game_coin),
    sum_soul_coins: num(row.sum_soul_coins),
    sum_bag_price: num(row.sum_bag_price),
    sum_send_order_bag_price: num(row.sum_send_order_bag_price),
  }))

  return { total, page, limit, list }
}
