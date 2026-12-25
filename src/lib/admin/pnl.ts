import { sql, type SQL } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { db } from '@/db'
import { mhConfig } from '@/db/schema'
import { eq } from 'drizzle-orm'
import {
  BAG_ACTION,
  BAG_SOURCE,
  BOX_COIN_LOG,
  COMMON_USER,
  INTEGRAL_LOG,
  IS_PAY_YES,
  IS_REFUND_NO,
  MARKET_STATUS_SOLD,
  ORDER_SOURCE,
  PAY_MODE,
  PENDING_SALE_STATUS,
  STATUS_NORMAL,
  TOUCH_GAME_IS_END_NO,
} from '@/lib/admin/constants'

function num(v: unknown): number {
  return Number(v ?? 0)
}

// 对齐 SaleService::symbolsFenToYuan
export function symbolsFenToYuan(price: unknown): number | string {
  const p = Math.trunc(num(price))
  if (p === 0) return '0'
  return Math.round((p / 100) * 100) / 100
}

// 对齐 SaleService / TopologyService 时间边界（东八区）
export function toStartTs(dateStr: string): string {
  const s = dateStr.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 00:00:00+08:00`
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) return `${s.replace('T', ' ')}+08:00`
  return s
}

export function toEndTs(dateStr: string): string {
  const s = dateStr.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 23:59:59+08:00`
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) return `${s.replace('T', ' ')}+08:00`
  return s
}

export async function getMarketHandlingCharge(): Promise<number> {
  const row = await db.select({ value: mhConfig.value }).from(mhConfig).where(eq(mhConfig.name, 'market_handling_charge')).limit(1)
  const raw = Number(row[0]?.value ?? 0)
  if (raw && raw <= 100 && raw >= 1) {
    return Math.round(((100 - raw) / 100) * 100) / 100
  }
  return 0.95
}

function isHxyf(): boolean {
  return process.env.APP_NAME === 'hxyf' || process.env.PLATFORM_KEY === 'hxyf'
}

const SORT_FIELDS = new Set([
  'mall_sum_price',
  'cash_sum_price',
  'total_price',
  'total_profit',
  'recharge_integral',
  'sum_integral',
])

const PLAY_BAG_SOURCES = sql.join(
  [
    BAG_SOURCE.boundless,
    BAG_SOURCE.limited,
    BAG_SOURCE.diy,
    BAG_SOURCE.stages,
    BAG_SOURCE.casing,
    BAG_SOURCE.wish,
    BAG_SOURCE.goldenKey,
    BAG_SOURCE.king,
    BAG_SOURCE.touch,
  ].map(id => sql`${id}`),
  sql`, `,
)

const BAG_IN_HAND = sql.join(
  [
    BAG_ACTION.normal,
    BAG_ACTION.lock,
    BAG_ACTION.give,
    BAG_ACTION.send,
    BAG_ACTION.market,
    BAG_ACTION.pending,
    BAG_ACTION.pendingSaleSuccess,
  ].map(id => sql`${id}`),
  sql`, `,
)

const BAG_WITH_CLOUD = sql.join(
  [
    BAG_ACTION.normal,
    BAG_ACTION.lock,
    BAG_ACTION.cloudSend,
    BAG_ACTION.give,
    BAG_ACTION.send,
    BAG_ACTION.market,
    BAG_ACTION.pending,
    BAG_ACTION.pendingSaleSuccess,
  ].map(id => sql`${id}`),
  sql`, `,
)

const POINTS_SOURCES = sql.join(
  [BAG_SOURCE.pointsMall, BAG_SOURCE.vipLevel, BAG_SOURCE.task].map(id => sql`${id}`),
  sql`, `,
)

const MILK_BAG_SOURCES = sql.join(
  [BAG_SOURCE.dayMilkSubsidy, BAG_SOURCE.weekMilkSubsidy].map(id => sql`${id}`),
  sql`, `,
)

const PENDING_STATUSES = sql.join(
  [PENDING_SALE_STATUS.approved, PENDING_SALE_STATUS.trading, PENDING_SALE_STATUS.success].map(id => sql`${id}`),
  sql`, `,
)

// 列表 SQL 活动赠币来源（无 SIGN_IN，对齐 getStatisticsSql）
const LIST_GIVE_INTEGRAL = sql.join(
  [
    INTEGRAL_LOG.activitySend,
    INTEGRAL_LOG.boxActivityReward,
    INTEGRAL_LOG.gameReward,
    INTEGRAL_LOG.vipDailyReward,
    INTEGRAL_LOG.exhibitionReward,
    INTEGRAL_LOG.rankingReward,
    INTEGRAL_LOG.wishExhibitionReward,
    INTEGRAL_LOG.flowRankingReward,
  ].map(id => sql`${id}`),
  sql`, `,
)

// getSale 活动赠币含 SIGN_IN_REWARD
const SALE_GIVE_INTEGRAL = sql.join(
  [
    INTEGRAL_LOG.activitySend,
    INTEGRAL_LOG.boxActivityReward,
    INTEGRAL_LOG.signInReward,
    INTEGRAL_LOG.gameReward,
    INTEGRAL_LOG.vipDailyReward,
    INTEGRAL_LOG.exhibitionReward,
    INTEGRAL_LOG.rankingReward,
    INTEGRAL_LOG.wishExhibitionReward,
    INTEGRAL_LOG.flowRankingReward,
  ].map(id => sql`${id}`),
  sql`, `,
)

const GIVE_BOX_COIN = sql.join(
  [
    BOX_COIN_LOG.activitySend,
    BOX_COIN_LOG.boxActivityReward,
    BOX_COIN_LOG.gameReward,
    BOX_COIN_LOG.exhibitionReward,
    BOX_COIN_LOG.rankingReward,
    BOX_COIN_LOG.wishExhibitionReward,
    BOX_COIN_LOG.flowRankingReward,
  ].map(id => sql`${id}`),
  sql`, `,
)

const MILK_INTEGRAL = sql.join(
  [INTEGRAL_LOG.milkSubsidy, INTEGRAL_LOG.dayMilkSubsidy, INTEGRAL_LOG.weekMilkSubsidy].map(id => sql`${id}`),
  sql`, `,
)

const MILK_BOX = sql.join(
  [BOX_COIN_LOG.milkSubsidy, BOX_COIN_LOG.dayMilkSubsidy, BOX_COIN_LOG.weekMilkSubsidy].map(id => sql`${id}`),
  sql`, `,
)

export type SaleUserListParams = {
  page: number
  limit: number
  uid: number | ''
  code: string
  phone: string
  startDate: string
  endDate: string
  sortField: string
  sortValue: string
  userIdentity: number
}

export type SaleUserListResult = {
  total: number
  page: number
  limit: number
  list: Record<string, unknown>[]
}

export type SaleStatisticsQueryOpts = {
  startDate: string
  endDate: string
  userWhere: SQL
  /** 传入则 orderWhere CASE 带 mu.user_identity（getSaleUserList）；Topology 不传 */
  orderUserIdentity?: number | null
  /** pending/recharge 子查询的 user_identity，默认 COMMON_USER */
  relatedUserIdentity?: number
  /** getSaleUserList=true；Topology getUserSale/Trumpet=false（对齐旧 PHP 无 status IN） */
  pendingRequireStatus?: boolean
  orderBySql?: SQL
}

// 对齐 SaleService::getStatisticsSql + getSelectFields（供盈亏列表 / Topology 复用）
export async function querySaleStatisticsRows(opts: SaleStatisticsQueryOpts): Promise<Record<string, unknown>[]> {
  const {
    startDate,
    endDate,
    userWhere,
    orderUserIdentity = null,
    relatedUserIdentity = COMMON_USER,
    pendingRequireStatus = false,
    orderBySql = sql.raw(`ORDER BY mu.uid DESC`),
  } = opts

  const startTs = toStartTs(startDate)
  const endTs = toEndTs(endDate)
  const marketHandlingCharge = await getMarketHandlingCharge()

  // CASE 内订单条件：对齐 $orderWhere（列表带身份，Topology 仅 is_pay + 非商城）
  const orderWhereCase =
    orderUserIdentity === null || orderUserIdentity === undefined
      ? sql`mo.is_pay = ${IS_PAY_YES} AND mo.source_id != ${ORDER_SOURCE.mall} AND mo.create_time >= ${startTs}::timestamptz AND mo.create_time <= ${endTs}::timestamptz`
      : sql`mu.user_identity = ${orderUserIdentity} AND mo.is_pay = ${IS_PAY_YES} AND mo.source_id != ${ORDER_SOURCE.mall} AND mo.create_time >= ${startTs}::timestamptz AND mo.create_time <= ${endTs}::timestamptz`
  const orderTimeWhere = sql`mo.create_time >= ${startTs}::timestamptz AND mo.create_time <= ${endTs}::timestamptz`

  const pendingStatusSql = pendingRequireStatus
    ? sql`AND ps.status IN (${PENDING_STATUSES})`
    : sql``

  const result = await db.execute(sql`
    SELECT
      mu.uid,
      mu.code,
      mu.nickname,
      mu.phone,
      mu.first_expenditure_time,
      (COALESCE(SUM(CASE WHEN ${orderWhereCase} THEN mo.price + mo.integral + mo.box_coin ELSE 0 END), 0)
        + COALESCE(MAX(mps.sum_pending_sale_commission), 0)
        + COALESCE(MAX(ro.sum_game_coin), 0)) AS total_price,
      COALESCE(SUM(CASE WHEN ${orderWhereCase} AND mo.pay_mode = ${PAY_MODE.integral} THEN mo.integral ELSE 0 END), 0) AS sum_integral,
      COALESCE(MAX(ro.sum_game_coin), 0) AS sum_game_coin,
      COALESCE(MAX(ro.rocket_cashout_amount), 0) AS rocket_cashout_amount,
      COALESCE(MAX(mpbr.game_coin_goods_price), 0) AS game_coin_goods_price,
      COALESCE(MAX(mil.recharge_sum_integral), 0) AS recharge_sum_integral,
      COALESCE(MAX(muro.recharge_integral), 0) AS recharge_integral,
      (COALESCE(MAX(mil.give_sum_integral), 0) + COALESCE(MAX(muro.recharge_gift_integral), 0)) AS give_sum_integral,
      COALESCE(MAX(mbcl.give_sum_box_coin), 0) AS give_sum_box_coin,
      (COALESCE(MAX(mpbr.sum_bag_price), 0) + COALESCE(MAX(mpbr.sum_recovery_price), 0)
        - COALESCE(MAX(mpbr.sum_play_recovery_price), 0) - COALESCE(MAX(mpbr.sum_play_bag_price), 0)
        - COALESCE(MAX(mpbr.sum_points_goods_price), 0) - COALESCE(MAX(mpbr.sum_monopoly_goods_price), 0)
        - COALESCE(MAX(mpbr.game_coin_goods_price), 0) - COALESCE(MAX(mpbr.sum_milk_subsidy_goods_price), 0)) AS activity_price,
      COALESCE(MAX(mil.milk_subsidy), 0) AS milk_subsidy,
      COALESCE(MAX(mil.season_reward), 0) AS season_reward,
      COALESCE(MAX(mbcl.milk_subsidy_box_coin), 0) AS milk_subsidy_box_coin,
      COALESCE(MAX(mbcl.season_reward_box_coin), 0) AS season_reward_box_coin,
      COALESCE(MAX(mpbr.sum_play_recovery_price), 0) AS sum_recovery_price,
      ROUND(COALESCE(MAX(mpbr.sum_market_price), 0) * ${marketHandlingCharge}, 0) AS sum_market_price,
      COALESCE(MAX(mm.sum_market_commission), 0) AS sum_market_commission,
      COALESCE(MAX(mps.sum_pending_sale_commission), 0) AS sum_pending_sale_commission,
      COALESCE(MAX(mpbr.sum_play_bag_price), 0) AS sum_bag_price,
      COALESCE(MAX(mpbr.sum_box_price), 0) AS sum_box_price,
      COALESCE(MAX(mpbr.sum_points_goods_price), 0) AS points_goods_price,
      COALESCE(MAX(mpbr.sum_monopoly_goods_price), 0) AS monopoly_goods_price,
      COALESCE(MAX(mpbr.sum_milk_subsidy_goods_price), 0) AS milk_subsidy_goods_price,
      COALESCE(MAX(kc.king_commission), 0) AS king_commission,
      COALESCE(SUM(CASE WHEN mo.is_pay = ${IS_PAY_YES} AND mo.source_id = ${ORDER_SOURCE.mall} AND ${orderTimeWhere} THEN mo.price ELSE 0 END), 0) AS mall_sum_price,
      COALESCE(SUM(CASE WHEN mo.is_pay = ${IS_PAY_YES} AND mo.source_id = ${ORDER_SOURCE.mall} AND ${orderTimeWhere} THEN mo.integral ELSE 0 END), 0) AS mall_sum_integral,
      COALESCE(MAX(mrprl.redpacket_sum_price), 0) AS redpacket_sum_price,
      COALESCE(MAX(mrprl.redpacket_sum_box_coin), 0) AS redpacket_sum_box_coin,
      COALESCE(SUM(CASE WHEN mo.pay_mode = ${PAY_MODE.cash} AND ${orderWhereCase} THEN mo.price END), 0) AS cash_sum_price,
      COALESCE(SUM(CASE WHEN mo.pay_mode = ${PAY_MODE.boxCoin} AND ${orderWhereCase} THEN mo.box_coin END), 0) AS sum_box_coin,
      (SUM(CASE WHEN ${orderWhereCase} THEN mo.price + mo.integral + mo.box_coin ELSE 0 END)
        + COALESCE(MAX(mps.sum_pending_sale_commission), 0)
        + COALESCE(MAX(ro.sum_game_coin), 0)
        + COALESCE(MAX(mpbr.game_coin_goods_price), 0)
        - COALESCE(MAX(mil.give_sum_integral), 0)
        - COALESCE(MAX(mbcl.give_sum_box_coin), 0)
        - COALESCE(MAX(mil.milk_subsidy), 0)
        - COALESCE(MAX(mbcl.milk_subsidy_box_coin), 0)
        - COALESCE(MAX(mil.season_reward), 0)
        - COALESCE(MAX(mbcl.season_reward_box_coin), 0)
        - COALESCE(MAX(mpbr.sum_recovery_price), 0)
        - COALESCE(MAX(mpbr.sum_bag_price), 0)
        - COALESCE(MAX(mpbr.sum_box_price), 0)
        - COALESCE(MAX(kc.king_commission), 0)
        - COALESCE(MAX(mrprl.redpacket_sum_price), 0)
        - COALESCE(MAX(mrprl.redpacket_sum_box_coin), 0)
        - COALESCE(MAX(ro.rocket_cashout_amount), 0)
        - COALESCE(MAX(muro.recharge_gift_integral), 0)
        - (COALESCE(MAX(mpbr.sum_market_price), 0) * ${marketHandlingCharge})
        + COALESCE(MAX(mm.sum_market_commission), 0)) AS total_profit
    FROM mh_user AS mu
    LEFT JOIN mh_order AS mo ON mo.uid = mu.uid
      AND mo.is_pay = ${IS_PAY_YES}
      AND mo.create_time >= ${startTs}::timestamptz
      AND mo.create_time <= ${endTs}::timestamptz
    LEFT JOIN (
      SELECT
        (SUM(CASE WHEN type = 1 AND source_id IN (${LIST_GIVE_INTEGRAL}) THEN num ELSE 0 END)
          - SUM(CASE WHEN type = 2 AND source_id = ${INTEGRAL_LOG.activitySend} THEN num ELSE 0 END)) AS give_sum_integral,
        SUM(CASE WHEN type = 1 AND source_id = ${INTEGRAL_LOG.seasonReward} THEN num ELSE 0 END) AS season_reward,
        (SUM(CASE WHEN type = 1 AND source_id IN (${MILK_INTEGRAL}) THEN num ELSE 0 END)
          - SUM(CASE WHEN type = 2 AND source_id IN (${MILK_INTEGRAL}) THEN num ELSE 0 END)) AS milk_subsidy,
        (SUM(CASE WHEN type = 1 AND source_id = ${INTEGRAL_LOG.platformRecharge} THEN num ELSE 0 END)
          - SUM(CASE WHEN type = 2 AND source_id = ${INTEGRAL_LOG.platformRecharge} THEN num ELSE 0 END)) AS recharge_sum_integral,
        uid
      FROM mh_integral_log
      WHERE create_time >= ${startTs}::timestamptz
        AND create_time <= ${endTs}::timestamptz
        AND source_id != ${INTEGRAL_LOG.kingCommission}
      GROUP BY uid
    ) AS mil ON mil.uid = mu.uid
    LEFT JOIN (
      SELECT
        (SUM(CASE WHEN type = 1 AND source_id IN (${GIVE_BOX_COIN}) THEN num ELSE 0 END)
          - SUM(CASE WHEN type = 2 AND source_id = ${BOX_COIN_LOG.activitySend} THEN num ELSE 0 END)) AS give_sum_box_coin,
        SUM(CASE WHEN type = 1 AND source_id = ${BOX_COIN_LOG.seasonReward} THEN num ELSE 0 END) AS season_reward_box_coin,
        (SUM(CASE WHEN type = 1 AND source_id IN (${MILK_BOX}) THEN num ELSE 0 END)
          - SUM(CASE WHEN type = 2 AND source_id IN (${MILK_BOX}) THEN num ELSE 0 END)) AS milk_subsidy_box_coin,
        uid
      FROM mh_box_coin_log
      WHERE create_time >= ${startTs}::timestamptz
        AND create_time <= ${endTs}::timestamptz
      GROUP BY uid
    ) AS mbcl ON mbcl.uid = mu.uid
    LEFT JOIN (
      SELECT
        SUM(CASE WHEN mpb.action_status = ${BAG_ACTION.cloudSend} THEN mg.recovery_price ELSE 0 END) AS sum_recovery_price,
        SUM(CASE WHEN mpb.action_status = ${BAG_ACTION.marketBuyout} THEN mg.recovery_price ELSE 0 END) AS sum_market_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_IN_HAND}) THEN mg.cost_price ELSE 0 END) AS sum_bag_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_ACTION.unbox}, ${BAG_ACTION.goodsBox}) THEN mg.cost_price ELSE 0 END) AS sum_box_price,
        SUM(CASE WHEN mpb.action_status = ${BAG_ACTION.cloudSend} AND mpb.source_id IN (${PLAY_BAG_SOURCES}) THEN mg.recovery_price ELSE 0 END) AS sum_play_recovery_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_IN_HAND}) AND mpb.source_id IN (${PLAY_BAG_SOURCES}) THEN mg.cost_price ELSE 0 END) AS sum_play_bag_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_WITH_CLOUD}) AND mpb.source_id IN (${POINTS_SOURCES}) THEN mg.cost_price ELSE 0 END) AS sum_points_goods_price,
        SUM(CASE WHEN mpb.action_status != ${BAG_ACTION.del} AND mpb.source_id = ${BAG_SOURCE.diamondMall} THEN mg.cost_price ELSE 0 END) AS game_coin_goods_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_WITH_CLOUD}) AND mpb.source_id = ${BAG_SOURCE.game} THEN mg.cost_price ELSE 0 END) AS sum_monopoly_goods_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_WITH_CLOUD}) AND mpb.source_id IN (${MILK_BAG_SOURCES}) THEN mg.cost_price ELSE 0 END) AS sum_milk_subsidy_goods_price,
        mpb.uid
      FROM mh_prize_bag AS mpb
      LEFT JOIN mh_goods AS mg ON mpb.goods_id = mg.goods_id
      WHERE mpb.uid > 0
        AND mpb.source_id != ${BAG_SOURCE.mall}
        AND mpb.source_id != ${BAG_SOURCE.give}
        AND mpb.source_id != ${BAG_SOURCE.market}
        AND mpb.create_time >= ${startTs}::timestamptz
        AND mpb.create_time <= ${endTs}::timestamptz
      GROUP BY mpb.uid
    ) AS mpbr ON mpbr.uid = mu.uid
    LEFT JOIN (
      SELECT sale_uid AS uid, SUM(handling_fee) AS sum_market_commission
      FROM mh_market
      WHERE status = ${MARKET_STATUS_SOLD}
        AND buy_time >= ${startTs}::timestamptz
        AND buy_time <= ${endTs}::timestamptz
      GROUP BY sale_uid
    ) AS mm ON mm.uid = mu.uid
    LEFT JOIN (
      SELECT rprl.uid,
        COALESCE(SUM(CASE WHEN rprl.coin_type = 1 THEN rprl.money ELSE 0 END), 0) AS redpacket_sum_price,
        COALESCE(SUM(CASE WHEN rprl.coin_type = 3 THEN rprl.money ELSE 0 END), 0) AS redpacket_sum_box_coin
      FROM mh_red_packet_receive_log AS rprl
      LEFT JOIN mh_red_packet AS rp ON rprl.red_packet_id = rp.red_packet_id
      LEFT JOIN mh_user AS u ON rp.uid = u.uid
      LEFT JOIN mh_user AS mu2 ON rprl.uid = mu2.uid
      WHERE mu2.user_identity = ${COMMON_USER}
        AND (u.user_identity = 1 OR u.user_identity = 2)
        AND rprl.create_time >= ${startTs}::timestamptz
        AND rprl.create_time <= ${endTs}::timestamptz
      GROUP BY rprl.uid
    ) AS mrprl ON mrprl.uid = mu.uid
    LEFT JOIN (
      SELECT ps.sale_uid AS uid,
        (COALESCE(SUM(ps.total_cost), 0) - COALESCE(SUM(ps.price), 0)) AS sum_pending_sale_commission
      FROM mh_pending_sale AS ps
      LEFT JOIN mh_user AS mu3 ON ps.sale_uid = mu3.uid
      WHERE mu3.user_identity = ${relatedUserIdentity}
        ${pendingStatusSql}
        AND ps.process_time >= ${startTs}::timestamptz
        AND ps.process_time <= ${endTs}::timestamptz
      GROUP BY ps.sale_uid
    ) AS mps ON mps.uid = mu.uid
    LEFT JOIN (
      SELECT uro.uid,
        COALESCE(SUM(uro.price), 0) AS recharge_integral,
        COALESCE(SUM(uro.gift_options), 0) AS recharge_gift_integral
      FROM mh_user_recharge_order AS uro
      LEFT JOIN mh_user AS mu4 ON uro.uid = mu4.uid
      WHERE mu4.user_identity = ${relatedUserIdentity}
        AND uro.is_pay = ${IS_PAY_YES}
        AND uro.pay_time >= ${startTs}::timestamptz
        AND uro.pay_time <= ${endTs}::timestamptz
      GROUP BY uro.uid
    ) AS muro ON muro.uid = mu.uid
    LEFT JOIN (
      SELECT mkc.receive_uid,
        COALESCE(SUM(mkc.integral), 0) AS king_commission
      FROM mh_king_commission AS mkc
      WHERE mkc.create_time >= ${startTs}::timestamptz
        AND mkc.create_time <= ${endTs}::timestamptz
      GROUP BY mkc.receive_uid
    ) AS kc ON kc.receive_uid = mu.uid
    LEFT JOIN (
      SELECT mro.uid,
        COALESCE(SUM(mro.bet_amount), 0) AS sum_game_coin,
        COALESCE(SUM(mro.cashout_amount), 0) AS rocket_cashout_amount
      FROM mh_rocket_order AS mro
      WHERE mro.create_time >= ${startTs}::timestamptz
        AND mro.create_time <= ${endTs}::timestamptz
      GROUP BY mro.uid
    ) AS ro ON ro.uid = mu.uid
    WHERE ${userWhere}
    GROUP BY mu.uid, mu.code, mu.nickname, mu.phone, mu.first_expenditure_time
    ${orderBySql}
  `)

  return result.rows as Record<string, unknown>[]
}

// 对齐 SaleService::getSaleUserList
export async function getSaleUserList(params: SaleUserListParams): Promise<SaleUserListResult> {
  const {
    page: pageIn,
    limit: limitIn,
    uid,
    code,
    phone,
    startDate,
    endDate,
    sortField: sortFieldIn,
    sortValue: sortValueIn,
    userIdentity,
  } = params

  const userConds: SQL[] = [sql`mu.user_identity = ${userIdentity}`]
  if (code) userConds.push(sql`mu.code = ${code}`)
  if (phone) userConds.push(sql`mu.phone = ${phone}`)
  if (uid) userConds.push(sql`mu.pid = ${uid}`)
  const userWhere = sql.join(userConds, sql` AND `)

  const sortField = SORT_FIELDS.has(sortFieldIn) ? sortFieldIn : 'total_profit'
  const sortValue = sortValueIn === 'desc' ? 'desc' : 'asc'
  // PG 需聚合 order_id；有排序字段时按别名排（白名单）
  const orderBySql =
    sortFieldIn && sortValueIn && SORT_FIELDS.has(sortFieldIn)
      ? sql.raw(`ORDER BY ${sortField} ${sortValue}, mu.uid DESC`)
      : sql.raw(`ORDER BY MAX(mo.order_id) DESC NULLS LAST, mu.uid DESC`)

  const innerRows = await querySaleStatisticsRows({
    startDate,
    endDate,
    userWhere,
    orderUserIdentity: userIdentity,
    relatedUserIdentity: userIdentity,
    pendingRequireStatus: true,
    orderBySql,
  })

  // 外层过滤：任一指标 > 0（对齐 PHP orWhere 链）
  const filtered = innerRows.filter(row =>
    num(row.total_profit) > 0 ||
    num(row.total_price) > 0 ||
    num(row.mall_sum_price) > 0 ||
    num(row.recharge_sum_integral) > 0 ||
    num(row.recharge_integral) > 0 ||
    num(row.mall_sum_integral) > 0 ||
    num(row.redpacket_sum_price) > 0 ||
    num(row.redpacket_sum_box_coin) > 0 ||
    num(row.give_sum_integral) > 0 ||
    num(row.give_sum_box_coin) > 0 ||
    num(row.activity_price) > 0 ||
    num(row.milk_subsidy) > 0 ||
    num(row.milk_subsidy_box_coin) > 0 ||
    num(row.season_reward) > 0 ||
    num(row.season_reward_box_coin) > 0 ||
    num(row.sum_market_price) > 0 ||
    num(row.sum_market_commission) > 0 ||
    num(row.sum_pending_sale_commission) > 0 ||
    num(row.sum_recovery_price) > 0 ||
    num(row.sum_bag_price) > 0 ||
    num(row.sum_box_price) > 0 ||
    num(row.king_commission) > 0 ||
    num(row.points_goods_price) > 0 ||
    num(row.sum_game_coin) > 0 ||
    num(row.rocket_cashout_amount) > 0 ||
    num(row.game_coin_goods_price) > 0 ||
    num(row.monopoly_goods_price) > 0 ||
    num(row.milk_subsidy_goods_price) > 0,
  )

  if (limitIn >= 1000) {
    return { total: 0, page: 0, limit: 0, list: filtered }
  }

  const total = filtered.length
  const page = pageIn > 0 ? pageIn : 1
  const limit = limitIn > 0 ? limitIn : 10
  const sliced = filtered.slice((page - 1) * limit, (page - 1) * limit + limit)

  if (sliced.length === 0) {
    return { total, page, limit, list: [] }
  }

  const uids = sliced.map(r => num(r.uid))
  const touchRows = await db.execute(sql`
    SELECT tg.uid, t.name
    FROM mh_touch_game AS tg
    LEFT JOIN mh_touch AS t ON tg.touch_id = t.touch_id
    WHERE tg.uid IN (${sql.join(uids.map(id => sql`${id}`), sql`, `)})
      AND tg.is_end = ${TOUCH_GAME_IS_END_NO}
  `)
  const touchByUid = new Map<number, string[]>()
  for (const row of touchRows.rows as { uid: unknown, name: unknown }[]) {
    const id = num(row.uid)
    const name = String(row.name ?? '')
    const arr = touchByUid.get(id) ?? []
    arr.push(name)
    touchByUid.set(id, arr)
  }

  const list = sliced.map(item => {
    const names = touchByUid.get(num(item.uid)) ?? []
    return {
      ...item,
      touch_game_not_end_num: names.length,
      touch_game_not_end_name: names,
    }
  })

  return { total, page, limit, list }
}

export type SaleStatisticsParams = {
  uid: number | ''
  startDate: string
  endDate: string
  code: string
  userIdentity: number
  phone: string
}

// 对齐 SaleService::getSale
export async function getSale(params: SaleStatisticsParams): Promise<{ list: Record<string, number>[] }> {
  const { uid, startDate, endDate, code, userIdentity, phone } = params
  const startTs = toStartTs(startDate)
  const endTs = toEndTs(endDate)

  // 有 code/phone/uid 时报销/消费强制空结果（对齐 PHP rbs_id/consumption_id <= 0）
  const excludeReimburseConsume = Boolean(code || phone || uid)

  const muExtra: SQL[] = []
  const moExtra: SQL[] = []
  const milExtra: SQL[] = []
  const mbclExtra: SQL[] = []
  const mpgExtra: SQL[] = []
  const redExtra: SQL[] = []
  const marketExtra: SQL[] = []
  const pendingExtra: SQL[] = []
  const rechargeExtra: SQL[] = []
  const kingExtra: SQL[] = []
  const rocketExtra: SQL[] = []

  if (code) {
    const c = sql`mu.code = ${code}`
    moExtra.push(c); muExtra.push(c); milExtra.push(c); mbclExtra.push(c); mpgExtra.push(c)
    redExtra.push(c); marketExtra.push(c); pendingExtra.push(c); rechargeExtra.push(c)
    kingExtra.push(c); rocketExtra.push(c)
  }
  if (phone) {
    const p = sql`mu.phone = ${phone}`
    moExtra.push(p); muExtra.push(p); milExtra.push(p); mbclExtra.push(p); mpgExtra.push(p)
    redExtra.push(p); marketExtra.push(p); pendingExtra.push(p); rechargeExtra.push(p)
    kingExtra.push(p); rocketExtra.push(p)
  }
  if (uid) {
    const u = sql`mu.pid = ${uid}`
    moExtra.push(u); muExtra.push(u); milExtra.push(u); mbclExtra.push(u); mpgExtra.push(u)
    redExtra.push(u); marketExtra.push(u); pendingExtra.push(u); rechargeExtra.push(u)
    kingExtra.push(u); rocketExtra.push(u)
  }

  const andExtra = (parts: SQL[]) => (parts.length ? sql` AND ${sql.join(parts, sql` AND `)}` : sql``)

  const marketHandlingCharge = await getMarketHandlingCharge()

  const [
    newUserRows,
    orderRows,
    pingTaiRows,
    boxCoinRows,
    giveBagRows,
    pendingRows,
    redPacketRows,
    reimbursementRows,
    commissionRows,
    userRechargeRows,
    kingRows,
    consumptionRows,
    rocketRows,
  ] = await Promise.all([
    db.execute(sql`
      SELECT COUNT(*)::bigint AS new_count_user
      FROM mh_user AS mu
      WHERE mu.user_identity = ${userIdentity}
        AND mu.create_time >= ${startTs}::timestamptz
        AND mu.create_time <= ${endTs}::timestamptz
        ${andExtra(muExtra)}
    `),
    db.execute(sql`
      SELECT
        COALESCE(SUM(CASE WHEN mo.source_id != ${ORDER_SOURCE.mall} THEN mo.price + mo.integral + mo.box_coin ELSE 0 END), 0) AS total_price,
        COALESCE(SUM(CASE WHEN mo.source_id != ${ORDER_SOURCE.mall} AND mo.pay_mode = ${PAY_MODE.integral} THEN mo.integral END), 0) AS sum_integral,
        COALESCE(SUM(CASE WHEN mo.source_id != ${ORDER_SOURCE.mall} AND mo.pay_mode = ${PAY_MODE.cash} THEN mo.price END), 0) AS cash_sum_price,
        COALESCE(SUM(CASE WHEN mo.source_id != ${ORDER_SOURCE.mall} AND mo.pay_mode = ${PAY_MODE.boxCoin} THEN mo.box_coin END), 0) AS sum_box_coin,
        COALESCE(SUM(CASE WHEN mo.source_id = ${ORDER_SOURCE.mall} THEN mo.price ELSE 0 END), 0) AS mall_sum_price,
        COALESCE(SUM(CASE WHEN mo.source_id = ${ORDER_SOURCE.mall} THEN mo.integral ELSE 0 END), 0) AS mall_sum_integral
      FROM mh_order AS mo
      LEFT JOIN mh_user AS mu ON mu.uid = mo.uid
      WHERE mo.is_pay = ${IS_PAY_YES}
        AND mo.is_refund = ${IS_REFUND_NO}
        AND mu.user_identity = ${userIdentity}
        AND mo.create_time >= ${startTs}::timestamptz
        AND mo.create_time <= ${endTs}::timestamptz
        ${andExtra(moExtra)}
    `),
    db.execute(sql`
      SELECT
        COALESCE(
          SUM(CASE WHEN mil.type = 1 AND mil.source_id = ${INTEGRAL_LOG.platformRecharge} THEN mil.num ELSE 0 END)
          - SUM(CASE WHEN mil.type = 2 AND mil.source_id = ${INTEGRAL_LOG.platformRecharge} THEN mil.num ELSE 0 END)
        , 0) AS recharge_sum_integral,
        COALESCE(
          SUM(CASE WHEN mil.type = 1 AND mil.source_id IN (${SALE_GIVE_INTEGRAL}) THEN mil.num ELSE 0 END)
          - SUM(CASE WHEN mil.type = 2 AND mil.source_id = ${INTEGRAL_LOG.activitySend} THEN mil.num ELSE 0 END)
        , 0) AS give_sum_integral,
        SUM(CASE WHEN mil.type = 1 AND mil.source_id = ${INTEGRAL_LOG.seasonReward} THEN mil.num ELSE 0 END) AS season_reward,
        COALESCE(
          SUM(CASE WHEN mil.type = 1 AND mil.source_id IN (${MILK_INTEGRAL}) THEN mil.num ELSE 0 END)
          - SUM(CASE WHEN mil.type = 2 AND mil.source_id IN (${MILK_INTEGRAL}) THEN mil.num ELSE 0 END)
        , 0) AS milk_subsidy
      FROM mh_integral_log AS mil
      LEFT JOIN mh_user AS mu ON mil.uid = mu.uid
      WHERE mu.user_identity = ${userIdentity}
        AND mil.source_id != ${INTEGRAL_LOG.kingCommission}
        AND mil.create_time >= ${startTs}::timestamptz
        AND mil.create_time <= ${endTs}::timestamptz
        ${andExtra(milExtra)}
    `),
    db.execute(sql`
      SELECT
        COALESCE(
          SUM(CASE WHEN mbcl.type = 1 AND mbcl.source_id IN (${GIVE_BOX_COIN}) THEN mbcl.num ELSE 0 END)
          - SUM(CASE WHEN mbcl.type = 2 AND mbcl.source_id = ${BOX_COIN_LOG.activitySend} THEN mbcl.num ELSE 0 END)
        , 0) AS give_sum_box_coin,
        SUM(CASE WHEN mbcl.type = 1 AND mbcl.source_id = ${BOX_COIN_LOG.seasonReward} THEN mbcl.num ELSE 0 END) AS season_reward_box_coin,
        COALESCE(
          SUM(CASE WHEN mbcl.type = 1 AND mbcl.source_id IN (${MILK_BOX}) THEN mbcl.num ELSE 0 END)
          - SUM(CASE WHEN mbcl.type = 2 AND mbcl.source_id IN (${MILK_BOX}) THEN mbcl.num ELSE 0 END)
        , 0) AS milk_subsidy_box_coin
      FROM mh_box_coin_log AS mbcl
      LEFT JOIN mh_user AS mu ON mbcl.uid = mu.uid
      WHERE mu.user_identity = ${userIdentity}
        AND mbcl.create_time >= ${startTs}::timestamptz
        AND mbcl.create_time <= ${endTs}::timestamptz
        ${andExtra(mbclExtra)}
    `),
    db.execute(sql`
      SELECT
        COALESCE(SUM(CASE WHEN mpg.action_status = ${BAG_ACTION.cloudSend} THEN mg.recovery_price ELSE 0 END), 0) AS sum_recovery_price,
        COALESCE(SUM(CASE WHEN mpg.action_status = ${BAG_ACTION.marketBuyout} THEN mg.recovery_price ELSE 0 END), 0) AS sum_market_price,
        COALESCE(SUM(CASE WHEN mpg.action_status IN (${BAG_IN_HAND}) THEN mg.cost_price ELSE 0 END), 0) AS sum_bag_price,
        COALESCE(SUM(CASE WHEN mpg.action_status IN (${BAG_ACTION.unbox}, ${BAG_ACTION.goodsBox}) THEN mg.cost_price ELSE 0 END), 0) AS sum_box_price,
        SUM(CASE WHEN mpg.action_status = ${BAG_ACTION.cloudSend} AND mpg.source_id IN (${PLAY_BAG_SOURCES}) THEN mg.recovery_price ELSE 0 END) AS sum_play_recovery_price,
        SUM(CASE WHEN mpg.action_status IN (${BAG_IN_HAND}) AND mpg.source_id IN (${PLAY_BAG_SOURCES}) THEN mg.cost_price ELSE 0 END) AS sum_play_bag_price,
        SUM(CASE WHEN mpg.action_status IN (${BAG_WITH_CLOUD}) AND mpg.source_id IN (${POINTS_SOURCES}) THEN mg.cost_price ELSE 0 END) AS sum_points_goods_price,
        SUM(CASE WHEN mpg.action_status != ${BAG_ACTION.del} AND mpg.source_id = ${BAG_SOURCE.diamondMall} THEN mg.cost_price ELSE 0 END) AS sum_game_coin_goods_price,
        SUM(CASE WHEN mpg.action_status IN (${BAG_WITH_CLOUD}) AND mpg.source_id = ${BAG_SOURCE.game} THEN mg.cost_price ELSE 0 END) AS sum_monopoly_goods_price,
        SUM(CASE WHEN mpg.action_status IN (${BAG_WITH_CLOUD}) AND mpg.source_id IN (${MILK_BAG_SOURCES}) THEN mg.cost_price ELSE 0 END) AS milk_subsidy_goods_price
      FROM mh_prize_bag AS mpg
      LEFT JOIN mh_user AS mu ON mpg.uid = mu.uid
      LEFT JOIN mh_goods AS mg ON mpg.goods_id = mg.goods_id
      WHERE mu.user_identity = ${userIdentity}
        AND mpg.source_id != ${BAG_SOURCE.mall}
        AND mpg.source_id != ${BAG_SOURCE.give}
        AND mpg.source_id != ${BAG_SOURCE.market}
        AND mpg.create_time >= ${startTs}::timestamptz
        AND mpg.create_time <= ${endTs}::timestamptz
        ${andExtra(mpgExtra)}
    `),
    db.execute(sql`
      SELECT (COALESCE(SUM(mps.total_cost), 0) - COALESCE(SUM(mps.price), 0)) AS sum_pending_sale_commission
      FROM mh_pending_sale AS mps
      LEFT JOIN mh_user AS mu ON mu.uid = mps.sale_uid
      WHERE mps.status IN (${PENDING_STATUSES})
        AND mu.user_identity = ${userIdentity}
        AND mps.process_time >= ${startTs}::timestamptz
        AND mps.process_time <= ${endTs}::timestamptz
        ${andExtra(pendingExtra)}
    `),
    db.execute(sql`
      SELECT
        COALESCE(SUM(CASE WHEN rprl.coin_type = 1 THEN rprl.money ELSE 0 END), 0) AS redpacket_sum_price,
        COALESCE(SUM(CASE WHEN rprl.coin_type = 3 THEN rprl.money ELSE 0 END), 0) AS redpacket_sum_box_coin
      FROM mh_red_packet_receive_log AS rprl
      LEFT JOIN mh_red_packet AS rp ON rprl.red_packet_id = rp.red_packet_id
      LEFT JOIN mh_user AS u ON rp.uid = u.uid
      LEFT JOIN mh_user AS mu ON rprl.uid = mu.uid
      WHERE mu.user_identity = ${COMMON_USER}
        AND (u.user_identity = 1 OR u.user_identity = 2)
        AND rprl.create_time >= ${startTs}::timestamptz
        AND rprl.create_time <= ${endTs}::timestamptz
        ${andExtra(redExtra)}
    `),
    excludeReimburseConsume
      ? Promise.resolve({ rows: [{ reimbursement: 0 }] })
      : db.execute(sql`
          SELECT COALESCE(SUM(price), 0) AS reimbursement
          FROM mh_reimbursement
          WHERE status = ${STATUS_NORMAL}
            AND input_time >= ${startTs}::timestamptz
            AND input_time <= ${endTs}::timestamptz
        `),
    db.execute(sql`
      SELECT COALESCE(SUM(mm.handling_fee), 0) AS sum_market_commission
      FROM mh_market AS mm
      LEFT JOIN mh_user AS mu ON mu.uid = mm.sale_uid
      WHERE mm.status = ${MARKET_STATUS_SOLD}
        AND mu.user_identity = ${COMMON_USER}
        AND mm.buy_time >= ${startTs}::timestamptz
        AND mm.buy_time <= ${endTs}::timestamptz
        ${andExtra(marketExtra)}
    `),
    db.execute(sql`
      SELECT
        COALESCE(SUM(uro.price), 0) AS recharge_integral,
        COALESCE(SUM(uro.gift_options), 0) AS recharge_gift_integral
      FROM mh_user_recharge_order AS uro
      LEFT JOIN mh_user AS mu ON mu.uid = uro.uid
      WHERE mu.user_identity = ${userIdentity}
        AND uro.is_pay = ${IS_PAY_YES}
        AND uro.pay_time >= ${startTs}::timestamptz
        AND uro.pay_time <= ${endTs}::timestamptz
        ${andExtra(rechargeExtra)}
    `),
    db.execute(sql`
      SELECT COALESCE(SUM(mkc.integral), 0) AS king_commission
      FROM mh_king_commission AS mkc
      LEFT JOIN mh_user AS mu ON mkc.receive_uid = mu.uid
      WHERE mu.user_identity = ${userIdentity}
        AND mkc.create_time >= ${startTs}::timestamptz
        AND mkc.create_time <= ${endTs}::timestamptz
        ${andExtra(kingExtra)}
    `),
    excludeReimburseConsume
      ? Promise.resolve({ rows: [{ consumption: 0 }] })
      : isHxyf()
        ? db.execute(sql`
            SELECT COALESCE(SUM(price), 0) AS consumption
            FROM mh_consumption
            WHERE status = ${STATUS_NORMAL}
              AND consumption_id NOT IN (3, 4, 5)
              AND create_time >= ${startTs}::timestamptz
              AND create_time <= ${endTs}::timestamptz
          `)
        : db.execute(sql`
            SELECT COALESCE(SUM(price), 0) AS consumption
            FROM mh_consumption
            WHERE status = ${STATUS_NORMAL}
              AND create_time >= ${startTs}::timestamptz
              AND create_time <= ${endTs}::timestamptz
          `),
    db.execute(sql`
      SELECT
        COALESCE(SUM(mro.bet_amount), 0) AS sum_game_coin,
        COALESCE(SUM(mro.cashout_amount), 0) AS sum_cashout_amount
      FROM mh_rocket_order AS mro
      LEFT JOIN mh_user AS mu ON mu.uid = mro.uid
      WHERE mu.user_identity = ${userIdentity}
        AND mro.create_time >= ${startTs}::timestamptz
        AND mro.create_time <= ${endTs}::timestamptz
        ${andExtra(rocketExtra)}
    `),
  ])

  const list = (orderRows.rows[0] ?? {}) as Record<string, unknown>
  const pingTai = (pingTaiRows.rows[0] ?? {}) as Record<string, unknown>
  const boxCoin = (boxCoinRows.rows[0] ?? {}) as Record<string, unknown>
  const giveBag = (giveBagRows.rows[0] ?? {}) as Record<string, unknown>
  const pendingSaleCommission = (pendingRows.rows[0] ?? {}) as Record<string, unknown>
  const redPacket = (redPacketRows.rows[0] ?? {}) as Record<string, unknown>
  const reimbursement = (reimbursementRows.rows[0] ?? {}) as Record<string, unknown>
  const commission = (commissionRows.rows[0] ?? {}) as Record<string, unknown>
  const userRecharge = (userRechargeRows.rows[0] ?? {}) as Record<string, unknown>
  const kingCommission = (kingRows.rows[0] ?? {}) as Record<string, unknown>
  const consumption = (consumptionRows.rows[0] ?? {}) as Record<string, unknown>
  const rocket = (rocketRows.rows[0] ?? {}) as Record<string, unknown>
  const newCountUser = num((newUserRows.rows[0] as { new_count_user?: unknown } | undefined)?.new_count_user)

  const data: Record<string, number> = {
    new_count_user: newCountUser,
    total_price: 0,
    sum_integral: 0,
    sum_game_coin: 0,
    cash_sum_price: 0,
    sum_box_coin: 0,
    recharge_sum_integral: 0,
    recharge_integral: 0,
    rocket_cashout_amount: 0,
    give_sum_integral: 0,
    give_sum_box_coin: 0,
    activity_price: 0,
    points_goods_price: 0,
    game_coin_goods_price: 0,
    monopoly_goods_price: 0,
    milk_subsidy_goods_price: 0,
    milk_subsidy: 0,
    milk_subsidy_box_coin: 0,
    season_reward: 0,
    season_reward_box_coin: 0,
    give_sum_goods: 0,
    roll_give_goods_price: 0,
    sum_recovery_price: 0,
    sum_market_price: 0,
    sum_market_commission: 0,
    sum_pending_sale_commission: 0,
    sum_pending_sale_price: 0,
    sum_bag_price: 0,
    sum_box_price: 0,
    king_commission: 0,
    mall_sum_price: 0,
    mall_sum_integral: 0,
    redpacket_sum_price: 0,
    redpacket_sum_box_coin: 0,
    reimbursement: 0,
    consumption: 0,
    total_profit: 0,
  }

  data.total_price = num(list.total_price) + num(pendingSaleCommission.sum_pending_sale_commission) + num(rocket.sum_game_coin)
  data.sum_integral = num(list.sum_integral)
  data.cash_sum_price = num(list.cash_sum_price)
  data.sum_box_coin = num(list.sum_box_coin)
  data.sum_game_coin = num(rocket.sum_game_coin)
  data.rocket_cashout_amount = num(rocket.sum_cashout_amount)
  data.recharge_sum_integral = num(pingTai.recharge_sum_integral)
  data.recharge_integral = num(userRecharge.recharge_integral)
  data.give_sum_integral = num(pingTai.give_sum_integral) + num(userRecharge.recharge_gift_integral)
  data.give_sum_box_coin = num(boxCoin.give_sum_box_coin)
  data.activity_price =
    num(giveBag.sum_bag_price) +
    num(giveBag.sum_recovery_price) -
    num(giveBag.sum_play_bag_price) -
    num(giveBag.sum_play_recovery_price) -
    num(giveBag.sum_points_goods_price) -
    num(giveBag.sum_game_coin_goods_price) -
    num(giveBag.sum_monopoly_goods_price) -
    num(giveBag.milk_subsidy_goods_price)
  data.points_goods_price = num(giveBag.sum_points_goods_price)
  data.game_coin_goods_price = num(giveBag.sum_game_coin_goods_price)
  data.monopoly_goods_price = num(giveBag.sum_monopoly_goods_price)
  data.milk_subsidy_goods_price = num(giveBag.milk_subsidy_goods_price)
  data.milk_subsidy = num(pingTai.milk_subsidy)
  data.season_reward = num(pingTai.season_reward)
  data.milk_subsidy_box_coin = num(boxCoin.milk_subsidy_box_coin)
  data.season_reward_box_coin = num(boxCoin.season_reward_box_coin)
  data.sum_recovery_price = num(giveBag.sum_play_recovery_price)
  data.sum_market_price = Math.round(num(giveBag.sum_market_price) * marketHandlingCharge * 100) / 100
  data.sum_market_commission = num(commission.sum_market_commission)
  data.sum_bag_price = num(giveBag.sum_play_bag_price)
  data.sum_box_price = num(giveBag.sum_box_price)
  data.king_commission = num(kingCommission.king_commission)
  data.sum_pending_sale_price = 0
  data.sum_pending_sale_commission = num(pendingSaleCommission.sum_pending_sale_commission)
  data.mall_sum_price = num(list.mall_sum_price)
  data.mall_sum_integral = num(list.mall_sum_integral)
  data.redpacket_sum_price = num(redPacket.redpacket_sum_price)
  data.redpacket_sum_box_coin = num(redPacket.redpacket_sum_box_coin)
  data.reimbursement = num(reimbursement.reimbursement)
  data.consumption = num(consumption.consumption)
  // 对齐 PHP round(...) 无精度参数 → 整数
  data.total_profit = Math.round(
    num(list.total_price) +
      num(pendingSaleCommission.sum_pending_sale_commission) +
      num(rocket.sum_game_coin) +
      num(giveBag.sum_game_coin_goods_price) -
      num(pingTai.give_sum_integral) -
      num(boxCoin.give_sum_box_coin) -
      num(pingTai.milk_subsidy) -
      num(boxCoin.milk_subsidy_box_coin) -
      num(pingTai.season_reward) -
      num(boxCoin.season_reward_box_coin) -
      num(giveBag.sum_recovery_price) -
      num(giveBag.sum_bag_price) -
      num(giveBag.sum_box_price) -
      num(kingCommission.king_commission) -
      num(redPacket.redpacket_sum_price) -
      num(redPacket.redpacket_sum_box_coin) -
      num(rocket.sum_cashout_amount) -
      num(reimbursement.reimbursement) -
      num(consumption.consumption) -
      num(userRecharge.recharge_gift_integral) -
      num(giveBag.sum_market_price) * marketHandlingCharge +
      num(commission.sum_market_commission),
  )

  return { list: [data] }
}

const HEADER1 = [
  ' ', ' ', '拉新', '水晶充值', '水晶总流水', '盲盒币总流水', '火箭投入', '代售手续费', '总流水', '总分解', '火箭结算',
  '钻石商城流水', '总成本', '宝箱成本', '魔王赏佣金', '活动赠送币', '活动赠送盲盒币', '活动赠送品', '积分商品成本价',
  '大富翁商品成本价', '奶补商品成本价', '赛季赠送', '赛季赠送盲盒币', '红包流水', '红包流水盲盒币', '奶补', '奶补盲盒币', '报销', '总盈亏',
]

const HEADER2 = [
  '用户UID', '用户code', '用户昵称', '用户手机号', '水晶充值', '水晶总流水', '盲盒币总流水', '火箭投入', '代售手续费',
  '总流水', '总分解', '火箭结算', '钻石商城流水', '总成本', '宝箱成本', '魔王赏佣金', '活动赠送币', '活动赠送盲盒币',
  '活动赠送品', '积分商品成本价', '大富翁商品成本价', '奶补商品成本价', '赛季赠送', '赛季赠送盲盒币', '红包流水',
  '红包流水盲盒币', '奶补', '奶补盲盒币', '总盈亏',
]

// 对齐 SaleService::outExcel：组装行数据并用 exceljs 生成 buffer
export async function buildPnlExcel(params: {
  uid: number | ''
  code: string
  startDate: string
  endDate: string
  sortField: string
  sortValue: string
  userIdentity: number
  phone: string
}): Promise<Buffer> {
  const list = await getSaleUserList({
    page: 1,
    limit: 100000,
    uid: params.uid,
    code: params.code,
    phone: params.phone,
    startDate: params.startDate,
    endDate: params.endDate,
    sortField: params.sortField,
    sortValue: params.sortValue,
    userIdentity: params.userIdentity,
  })
  const listTotal = await getSale({
    uid: params.uid,
    startDate: params.startDate,
    endDate: params.endDate,
    code: params.code,
    userIdentity: params.userIdentity,
    phone: params.phone,
  })
  const total = listTotal.list[0]

  const summaryRow = [
    ' ',
    ' ',
    total.new_count_user,
    symbolsFenToYuan(total.recharge_integral),
    symbolsFenToYuan(total.sum_integral),
    symbolsFenToYuan(total.sum_box_coin),
    symbolsFenToYuan(total.sum_game_coin),
    symbolsFenToYuan(total.sum_pending_sale_commission),
    symbolsFenToYuan(total.total_price),
    symbolsFenToYuan(total.sum_recovery_price),
    symbolsFenToYuan(total.rocket_cashout_amount),
    symbolsFenToYuan(total.game_coin_goods_price),
    symbolsFenToYuan(total.sum_bag_price),
    symbolsFenToYuan(total.sum_box_price),
    symbolsFenToYuan(total.king_commission),
    symbolsFenToYuan(total.give_sum_integral),
    symbolsFenToYuan(total.give_sum_box_coin),
    symbolsFenToYuan(total.activity_price),
    symbolsFenToYuan(total.points_goods_price),
    symbolsFenToYuan(total.monopoly_goods_price),
    symbolsFenToYuan(total.milk_subsidy_goods_price),
    symbolsFenToYuan(total.season_reward),
    symbolsFenToYuan(total.season_reward_box_coin),
    symbolsFenToYuan(total.redpacket_sum_price),
    symbolsFenToYuan(total.redpacket_sum_box_coin),
    symbolsFenToYuan(total.milk_subsidy),
    symbolsFenToYuan(total.milk_subsidy_box_coin),
    symbolsFenToYuan(total.reimbursement),
    symbolsFenToYuan(total.total_profit),
  ]

  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('统计')
  sheet.addRow(HEADER1)
  sheet.addRow(summaryRow)
  sheet.addRow(HEADER2)

  for (const value of list.list) {
    sheet.addRow([
      value.uid,
      value.code,
      value.nickname,
      value.phone,
      symbolsFenToYuan(value.recharge_integral),
      symbolsFenToYuan(value.sum_integral),
      symbolsFenToYuan(value.sum_box_coin),
      symbolsFenToYuan(value.sum_game_coin),
      symbolsFenToYuan(value.sum_pending_sale_commission),
      symbolsFenToYuan(value.total_price),
      symbolsFenToYuan(value.sum_recovery_price),
      symbolsFenToYuan(value.rocket_cashout_amount),
      symbolsFenToYuan(value.game_coin_goods_price),
      symbolsFenToYuan(value.sum_bag_price),
      symbolsFenToYuan(value.sum_box_price),
      symbolsFenToYuan(value.king_commission),
      symbolsFenToYuan(value.give_sum_integral),
      symbolsFenToYuan(value.give_sum_box_coin),
      symbolsFenToYuan(value.activity_price),
      symbolsFenToYuan(value.points_goods_price),
      symbolsFenToYuan(value.monopoly_goods_price),
      symbolsFenToYuan(value.milk_subsidy_goods_price),
      symbolsFenToYuan(value.season_reward),
      symbolsFenToYuan(value.season_reward_box_coin),
      symbolsFenToYuan(value.redpacket_sum_price),
      symbolsFenToYuan(value.redpacket_sum_box_coin),
      symbolsFenToYuan(value.milk_subsidy),
      symbolsFenToYuan(value.milk_subsidy_box_coin),
      symbolsFenToYuan(value.total_profit),
    ])
  }

  // 对齐 PHP setColumnWidth / setRowHeight / merge
  const colWidths = [15, 15, 15, 15, 15, 18, 18, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15]
  colWidths.forEach((w, i) => {
    sheet.getColumn(i + 1).width = w
  })
  sheet.getRow(1).height = 40
  sheet.getRow(3).height = 40
  sheet.mergeCells('A1:C1')
  sheet.mergeCells('A2:C2')
  for (const rowIdx of [1, 3]) {
    const row = sheet.getRow(rowIdx)
    row.font = { size: 12, bold: true }
    row.alignment = { vertical: 'middle', horizontal: 'center' }
  }

  const buf = await workbook.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function pnlExcelFilename(startDate: string, endDate: string): string {
  const fmt = (d: string) => {
    const t = Date.parse(d.replace(/-/g, '/'))
    if (Number.isNaN(t)) return d.slice(0, 10).replace(/-/g, '')
    const dt = new Date(t)
    const y = dt.getFullYear()
    const m = String(dt.getMonth() + 1).padStart(2, '0')
    const day = String(dt.getDate()).padStart(2, '0')
    return `${y}${m}${day} ` // 对齐 PHP date('Ymd ', ...)
  }
  if (startDate && endDate) {
    return `${fmt(startDate)}_${fmt(endDate)}Order.xlsx`
  }
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${y}${m}${day} Order.xlsx`
}
