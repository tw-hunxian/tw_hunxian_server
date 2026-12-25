import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import {
  BAG_ACTION,
  BAG_SOURCE,
  BOX_COIN_LOG,
  COMMON_USER,
  INTEGRAL_LOG,
  IS_PAY_YES,
  MARKET_STATUS_SOLD,
  ORDER_SOURCE,
  PAY_MODE,
} from '@/lib/admin/constants'
import {
  getMarketHandlingCharge,
  querySaleStatisticsRows,
  toEndTs,
  toStartTs,
} from '@/lib/admin/pnl'

export type TopologyParams = {
  code: string
  phone: string
  startDate: string
  endDate: string
}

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

// give 统计积分/大富翁商品：不含市集/代售状态（对齐 getGiveStatisticsSql）
const BAG_HOLD_NO_MARKET = sql.join(
  [BAG_ACTION.normal, BAG_ACTION.lock, BAG_ACTION.cloudSend, BAG_ACTION.give, BAG_ACTION.send].map(id => sql`${id}`),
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

type TopologyUser = {
  uid: number
  code: string
  lastLoginIp: string
}

// 对齐 TopologyService::getUserData；无 code/phone 时返回 null
async function getTopologyUser(code: string, phone: string): Promise<TopologyUser | null> {
  const conds: SQL[] = []
  if (code) conds.push(sql`code = ${code}`)
  if (phone) conds.push(sql`phone = ${phone}`)
  if (conds.length === 0) return null

  const rows = await db.execute(sql`
    SELECT uid, code, last_login_ip AS "lastLoginIp"
    FROM mh_user
    WHERE ${sql.join(conds, sql` AND `)}
    LIMIT 1
  `)
  const row = rows.rows[0] as { uid: unknown, code: unknown, lastLoginIp: unknown } | undefined
  if (!row) return null
  return {
    uid: Number(row.uid),
    code: String(row.code ?? ''),
    lastLoginIp: String(row.lastLoginIp ?? ''),
  }
}

function buildUserWhere(code: string, phone: string): SQL | null {
  const conds: SQL[] = []
  if (code) conds.push(sql`mu.code = ${code}`)
  if (phone) conds.push(sql`mu.phone = ${phone}`)
  if (conds.length === 0) return null
  return sql.join(conds, sql` AND `)
}

// 对齐 TopologyService::getUserSaleData → 单行或 {}
export async function getUserSaleData(params: TopologyParams): Promise<Record<string, unknown>> {
  const userWhere = buildUserWhere(params.code, params.phone) ?? sql`TRUE`
  const rows = await querySaleStatisticsRows({
    startDate: params.startDate,
    endDate: params.endDate,
    userWhere,
    orderUserIdentity: null,
    relatedUserIdentity: COMMON_USER,
    pendingRequireStatus: false,
  })
  return rows[0] ?? {}
}

// 对齐 TopologyService::getPlatformData
export async function getPlatformData(params: TopologyParams): Promise<Record<string, unknown>[]> {
  const user = await getTopologyUser(params.code, params.phone)
  if (!user) return []

  const startTs = toStartTs(params.startDate)
  const endTs = toEndTs(params.endDate)
  const uid = user.uid

  // PG HAVING 不能直接用 SELECT 别名，包一层再筛
  const result = await db.execute(sql`
    SELECT * FROM (
      SELECT
        a.admin_id,
        a.nickname,
        COALESCE(msr.day_subsidy, 0) AS day_milk_subsidy_integral,
        COALESCE(msr.week_subsidy, 0) AS week_milk_subsidy_integral,
        COALESCE(msr.mall_subsidy, 0) AS mall_milk_subsidy_integral,
        COALESCE(msggl.sys_give_recovery_price, 0) AS sys_give_recovery_price,
        COALESCE(mil.give_sum, 0) AS give_sum_integral,
        COALESCE(mil.recharge_sum, 0) AS recharge_sum_integral,
        COALESCE(mrwr.roll_recovery_price, 0) AS roll_recovery_price
      FROM mh_admin AS a
      LEFT JOIN (
        SELECT
          admin_id,
          SUM(CASE WHEN type = 1 THEN milk_subsidy_integral ELSE 0 END) AS day_subsidy,
          SUM(CASE WHEN type = 2 THEN milk_subsidy_integral ELSE 0 END) AS week_subsidy,
          SUM(CASE WHEN type = 3 THEN milk_subsidy_integral ELSE 0 END) AS mall_subsidy
        FROM mh_milk_subsidy_record
        WHERE uid = ${uid}
          AND start_time >= ${startTs}::timestamptz
          AND start_time <= ${endTs}::timestamptz
        GROUP BY admin_id
      ) AS msr ON msr.admin_id = a.admin_id
      LEFT JOIN (
        SELECT sggl.admin_id, SUM(g.recovery_price) AS sys_give_recovery_price
        FROM mh_sys_goods_give_log AS sggl
        LEFT JOIN mh_goods AS g ON g.goods_id = sggl.goods_id
        WHERE sggl.uid = ${uid}
          AND sggl.create_time >= ${startTs}::timestamptz
          AND sggl.create_time <= ${endTs}::timestamptz
        GROUP BY sggl.admin_id
      ) AS msggl ON msggl.admin_id = a.admin_id
      LEFT JOIN (
        SELECT
          admin_id,
          COALESCE(
            SUM(CASE WHEN type = 1 AND source_id = ${INTEGRAL_LOG.activitySend} THEN num ELSE 0 END)
            - SUM(CASE WHEN type = 2 AND source_id = ${INTEGRAL_LOG.activitySend} THEN num ELSE 0 END)
          , 0) AS give_sum,
          COALESCE(
            SUM(CASE WHEN type = 1 AND source_id = ${INTEGRAL_LOG.platformRecharge} THEN num ELSE 0 END)
            - SUM(CASE WHEN type = 2 AND source_id = ${INTEGRAL_LOG.platformRecharge} THEN num ELSE 0 END)
          , 0) AS recharge_sum
        FROM mh_integral_log
        WHERE uid = ${uid}
          AND create_time >= ${startTs}::timestamptz
          AND create_time <= ${endTs}::timestamptz
          AND source_id IN (${INTEGRAL_LOG.activitySend}, ${INTEGRAL_LOG.platformRecharge})
        GROUP BY admin_id
      ) AS mil ON mil.admin_id = a.admin_id
      LEFT JOIN (
        SELECT r.admin_id, SUM(g.recovery_price) AS roll_recovery_price
        FROM mh_roll AS r
        LEFT JOIN mh_roll_winning_record AS rwr ON rwr.roll_id = r.roll_id
        LEFT JOIN mh_goods AS g ON g.goods_id = rwr.attr_value
          AND rwr.uid = ${uid}
          AND rwr.attr_type = 1
          AND rwr.create_time >= ${startTs}::timestamptz
          AND rwr.create_time <= ${endTs}::timestamptz
        GROUP BY r.admin_id
      ) AS mrwr ON mrwr.admin_id = a.admin_id
    ) AS t
    WHERE day_milk_subsidy_integral > 0
      OR week_milk_subsidy_integral > 0
      OR mall_milk_subsidy_integral > 0
      OR sys_give_recovery_price > 0
      OR give_sum_integral > 0
      OR recharge_sum_integral > 0
      OR roll_recovery_price > 0
  `)

  return result.rows as Record<string, unknown>[]
}

// 对齐 TopologyService::getPromotionData（user_identity=2 推广员）
export async function getPromotionData(params: TopologyParams): Promise<Record<string, unknown>[]> {
  const user = await getTopologyUser(params.code, params.phone)
  if (!user) return []

  const startTs = toStartTs(params.startDate)
  const endTs = toEndTs(params.endDate)
  const uid = user.uid

  const result = await db.execute(sql`
    SELECT * FROM (
      SELECT
        u.uid,
        u.nickname,
        COALESCE(mrprl.red_packet_money, 0) AS red_packet_money,
        COALESCE(mrwr.roll_recovery_price, 0) AS roll_recovery_price,
        COALESCE(ucsr.sub_coupon_count, 0) AS sub_coupon_count,
        COALESCE(ucsr.sub_coupon_money, 0) AS sub_coupon_money,
        COALESCE(ucsr.dis_coupon_count, 0) AS dis_coupon_count
      FROM mh_user AS u
      LEFT JOIN (
        SELECT rp.uid, SUM(rprl.money) AS red_packet_money
        FROM mh_red_packet AS rp
        LEFT JOIN mh_red_packet_receive_log AS rprl ON rprl.red_packet_id = rp.red_packet_id
        WHERE rprl.uid = ${uid}
          AND rprl.create_time >= ${startTs}::timestamptz
          AND rprl.create_time <= ${endTs}::timestamptz
        GROUP BY rp.uid
      ) AS mrprl ON mrprl.uid = u.uid
      LEFT JOIN (
        SELECT r.uid, SUM(g.recovery_price) AS roll_recovery_price
        FROM mh_roll AS r
        LEFT JOIN mh_roll_winning_record AS rwr ON rwr.roll_id = r.roll_id
        LEFT JOIN mh_goods AS g ON g.goods_id = rwr.attr_value
        WHERE rwr.uid = ${uid}
          AND rwr.attr_type = 1
          AND rwr.create_time >= ${startTs}::timestamptz
          AND rwr.create_time <= ${endTs}::timestamptz
          AND r.uid > 0
        GROUP BY r.uid
      ) AS mrwr ON mrwr.uid = u.uid
      LEFT JOIN (
        SELECT
          ucsr.send_uid,
          COUNT(CASE WHEN c.attr_type = 1 THEN 1 END) AS sub_coupon_count,
          SUM(CASE WHEN c.attr_type = 1 THEN c.attr_value ELSE 0 END) AS sub_coupon_money,
          COUNT(CASE WHEN c.attr_type = 2 THEN 1 END) AS dis_coupon_count
        FROM mh_user_coupons_source_record AS ucsr
        LEFT JOIN mh_coupon AS c ON c.coupon_id = ucsr.coupon_id
        WHERE ucsr.receive_uid = ${uid}
          AND ucsr.create_time >= ${startTs}::timestamptz
          AND ucsr.create_time <= ${endTs}::timestamptz
          AND ucsr.source_id IN (4, 6)
        GROUP BY ucsr.send_uid
      ) AS ucsr ON ucsr.send_uid = u.uid
      WHERE u.user_identity = 2
    ) AS t
    WHERE red_packet_money > 0
      OR roll_recovery_price > 0
      OR sub_coupon_count > 0
      OR sub_coupon_money > 0
      OR dis_coupon_count > 0
  `)

  return result.rows as Record<string, unknown>[]
}

// 对齐 TopologyService::getTrumpetData：同 IP 排除本人
export async function getTrumpetData(params: TopologyParams): Promise<Record<string, unknown>[]> {
  const user = await getTopologyUser(params.code, params.phone)
  if (!user) return []

  return querySaleStatisticsRows({
    startDate: params.startDate,
    endDate: params.endDate,
    userWhere: sql`mu.last_login_ip = ${user.lastLoginIp} AND mu.code <> ${user.code}`,
    orderUserIdentity: null,
    relatedUserIdentity: COMMON_USER,
    pendingRequireStatus: false,
  })
}

type GiveSide = 'out' | 'in'

// 对齐 TopologyService::getGiveStatisticsSql + getSelectFields + give_sum_recovery_price
async function queryGiveStatistics(params: TopologyParams, side: GiveSide): Promise<Record<string, unknown>[]> {
  const user = await getTopologyUser(params.code, params.phone)
  if (!user) return []

  const startTs = toStartTs(params.startDate)
  const endTs = toEndTs(params.endDate)
  const marketHandlingCharge = await getMarketHandlingCharge()
  const uid = user.uid

  // out：赠出方=当前用户，统计对方(receive)；in：获赠方=当前用户，统计对方(give)
  const giveUidFilter = side === 'out' ? sql`go.give_uid = ${uid}` : sql`go.receive_uid = ${uid}`
  const altUserJoin = side === 'out' ? sql`mu.uid = go.receive_uid` : sql`mu.uid = go.give_uid`

  // orderWhere：对齐 Topology 无 user_identity
  const orderWhereCase = sql`mo.is_pay = ${IS_PAY_YES} AND mo.source_id != ${ORDER_SOURCE.mall} AND mo.create_time >= ${startTs}::timestamptz AND mo.create_time <= ${endTs}::timestamptz`
  const orderTimeWhere = sql`mo.create_time >= ${startTs}::timestamptz AND mo.create_time <= ${endTs}::timestamptz`

  // mil：give 版排除 REFUND_GOODS + KING_COMMISSION（与 getStatisticsSql 仅排 king 不同）
  // muro：旧 PHP 把 price+gift 合成 recharge_integral，无单独 gift → give_sum 不加赠送（对齐 quirk）
  // mpbr：CASE 内排 mall/give，WHERE 仅排 give（无 FORCE INDEX）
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
        + COALESCE(MAX(mm.sum_market_commission), 0)) AS total_profit,
      COALESCE(SUM(go.total_recovery_price), 0) AS give_sum_recovery_price
    FROM mh_give_order AS go
    LEFT JOIN mh_user AS mu ON ${altUserJoin}
    LEFT JOIN mh_order AS mo ON mo.uid = mu.uid
      AND ${orderTimeWhere}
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
        AND source_id NOT IN (${INTEGRAL_LOG.refundGoods}, ${INTEGRAL_LOG.kingCommission})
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
        SUM(CASE WHEN mpb.action_status = ${BAG_ACTION.cloudSend}
          AND mpb.source_id != ${BAG_SOURCE.mall} AND mpb.source_id != ${BAG_SOURCE.give}
          THEN mg.recovery_price ELSE 0 END) AS sum_recovery_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_IN_HAND})
          AND mpb.source_id != ${BAG_SOURCE.mall} AND mpb.source_id != ${BAG_SOURCE.give}
          THEN mg.cost_price ELSE 0 END) AS sum_bag_price,
        SUM(CASE WHEN mpb.action_status = ${BAG_ACTION.marketBuyout} THEN mg.recovery_price ELSE 0 END) AS sum_market_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_ACTION.unbox}, ${BAG_ACTION.goodsBox})
          AND mpb.source_id != ${BAG_SOURCE.mall} AND mpb.source_id != ${BAG_SOURCE.give}
          THEN mg.cost_price ELSE 0 END) AS sum_box_price,
        SUM(CASE WHEN mpb.action_status = ${BAG_ACTION.cloudSend} AND mpb.source_id IN (${PLAY_BAG_SOURCES})
          THEN mg.recovery_price ELSE 0 END) AS sum_play_recovery_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_IN_HAND}) AND mpb.source_id IN (${PLAY_BAG_SOURCES})
          THEN mg.cost_price ELSE 0 END) AS sum_play_bag_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_HOLD_NO_MARKET}) AND mpb.source_id IN (${POINTS_SOURCES})
          THEN mg.cost_price ELSE 0 END) AS sum_points_goods_price,
        SUM(CASE WHEN mpb.action_status != ${BAG_ACTION.del} AND mpb.source_id = ${BAG_SOURCE.diamondMall}
          THEN mg.cost_price ELSE 0 END) AS game_coin_goods_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_HOLD_NO_MARKET}) AND mpb.source_id = ${BAG_SOURCE.game}
          THEN mg.cost_price ELSE 0 END) AS sum_monopoly_goods_price,
        SUM(CASE WHEN mpb.action_status IN (${BAG_WITH_CLOUD}) AND mpb.source_id IN (${MILK_BAG_SOURCES})
          THEN mg.cost_price ELSE 0 END) AS sum_milk_subsidy_goods_price,
        mpb.uid
      FROM mh_prize_bag AS mpb
      LEFT JOIN mh_goods AS mg ON mpb.goods_id = mg.goods_id
      WHERE mpb.create_time >= ${startTs}::timestamptz
        AND mpb.create_time <= ${endTs}::timestamptz
        AND mpb.source_id != ${BAG_SOURCE.give}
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
      WHERE mu3.user_identity = ${COMMON_USER}
        AND ps.process_time >= ${startTs}::timestamptz
        AND ps.process_time <= ${endTs}::timestamptz
      GROUP BY ps.sale_uid
    ) AS mps ON mps.uid = mu.uid
    LEFT JOIN (
      SELECT uro.uid,
        COALESCE(SUM(uro.price) + SUM(uro.gift_options), 0) AS recharge_integral,
        0 AS recharge_gift_integral
      FROM mh_user_recharge_order AS uro
      LEFT JOIN mh_user AS mu4 ON uro.uid = mu4.uid
      WHERE mu4.user_identity = ${COMMON_USER}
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
    WHERE ${giveUidFilter}
      AND go.create_time >= ${startTs}::timestamptz
      AND go.create_time <= ${endTs}::timestamptz
    GROUP BY mu.uid, mu.code, mu.nickname, mu.phone, mu.first_expenditure_time
  `)

  return result.rows as Record<string, unknown>[]
}

export async function getGiveOutData(params: TopologyParams): Promise<Record<string, unknown>[]> {
  return queryGiveStatistics(params, 'out')
}

export async function getGiveInData(params: TopologyParams): Promise<Record<string, unknown>[]> {
  return queryGiveStatistics(params, 'in')
}
