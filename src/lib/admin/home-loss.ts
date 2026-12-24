import { sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhConfig } from '@/db/schema'
import {
  APP_TZ,
  BAG_ACTION,
  BAG_SOURCE,
  BOX_COIN_LOG,
  COMMON_USER,
  INTEGRAL_LOG,
  PENDING_SALE_STATUS,
  STATUS_NORMAL,
} from '@/lib/admin/constants'
import { eq } from 'drizzle-orm'

function num(v: unknown): number {
  return Number(v ?? 0)
}

function dateKey(v: unknown): string {
  if (v instanceof Date) {
    const y = v.getFullYear()
    const m = String(v.getMonth() + 1).padStart(2, '0')
    const d = String(v.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  const s = String(v ?? '')
  return s.slice(0, 10)
}

async function getMarketHandlingCharge(): Promise<number> {
  const row = await db.select({ value: mhConfig.value }).from(mhConfig).where(eq(mhConfig.name, 'market_handling_charge')).limit(1)
  const raw = Number(row[0]?.value ?? 0)
  if (raw && raw <= 100 && raw >= 1) {
    return Math.round(((100 - raw) / 100) * 100) / 100
  }
  return 0.95
}

// 对齐 SaleService::getLossPrice：按日汇总成本项，返回 date -> loss（分）
export async function getLossPrice(dates: string[]): Promise<Record<string, number>> {
  if (dates.length === 0) return {}

  const dateList = sql.join(
    dates.map(d => sql`${d}`),
    sql`, `,
  )
  const tz = APP_TZ

  const giveIntegralSources = sql.join(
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
  const milkIntegralSources = sql.join(
    [INTEGRAL_LOG.milkSubsidy, INTEGRAL_LOG.dayMilkSubsidy, INTEGRAL_LOG.weekMilkSubsidy].map(id => sql`${id}`),
    sql`, `,
  )
  const giveBoxSources = sql.join(
    [
      BOX_COIN_LOG.activitySend,
      BOX_COIN_LOG.boxActivityReward,
      BOX_COIN_LOG.gameReward,
      BOX_COIN_LOG.seasonReward,
      BOX_COIN_LOG.milkSubsidy,
      BOX_COIN_LOG.exhibitionReward,
      BOX_COIN_LOG.rankingReward,
      BOX_COIN_LOG.wishExhibitionReward,
      BOX_COIN_LOG.dayMilkSubsidy,
      BOX_COIN_LOG.weekMilkSubsidy,
      BOX_COIN_LOG.flowRankingReward,
    ].map(id => sql`${id}`),
    sql`, `,
  )
  const bagInHandStatuses = sql.join(
    [
      BAG_ACTION.normal,
      BAG_ACTION.lock,
      BAG_ACTION.give,
      BAG_ACTION.send,
      BAG_ACTION.unbox,
      BAG_ACTION.goodsBox,
      BAG_ACTION.market,
      BAG_ACTION.pending,
      BAG_ACTION.pendingSaleSuccess,
    ].map(id => sql`${id}`),
    sql`, `,
  )
  const pendingStatuses = sql.join(
    [PENDING_SALE_STATUS.approved, PENDING_SALE_STATUS.trading, PENDING_SALE_STATUS.success].map(id => sql`${id}`),
    sql`, `,
  )

  const [
    pingTaiRows,
    giveBagRows,
    redPacketRows,
    reimbursementRows,
    marketCommissionRows,
    pendingSaleRows,
    kingCommissionRows,
    consumptionRows,
    boxCoinRows,
    rocketRows,
    rechargeGiftRows,
  ] = await Promise.all([
    db.execute(sql`
      SELECT (mil.create_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(
          SUM(CASE WHEN mil.type = 1 AND mil.source_id IN (${giveIntegralSources}) THEN mil.num ELSE 0 END)
          - SUM(CASE WHEN mil.type = 2 AND mil.source_id = ${INTEGRAL_LOG.activitySend} THEN mil.num ELSE 0 END)
        , 0) AS give_sum_integral,
        COALESCE(SUM(CASE WHEN mil.type = 1 AND mil.source_id = ${INTEGRAL_LOG.seasonReward} THEN mil.num ELSE 0 END), 0) AS season_reward,
        COALESCE(
          SUM(CASE WHEN mil.type = 1 AND mil.source_id IN (${milkIntegralSources}) THEN mil.num ELSE 0 END)
          - SUM(CASE WHEN mil.type = 2 AND mil.source_id IN (${milkIntegralSources}) THEN mil.num ELSE 0 END)
        , 0) AS milk_subsidy
      FROM mh_integral_log AS mil
      LEFT JOIN mh_user AS mu ON mu.uid = mil.uid
      WHERE mu.user_identity = ${COMMON_USER}
        AND mil.source_id != ${INTEGRAL_LOG.kingCommission}
        AND (mil.create_time AT TIME ZONE ${tz})::date::text IN (${dateList})
      GROUP BY 1
    `), // GROUP BY 1：避免 AT TIME ZONE 参数占位与 SELECT 列不一致导致 PG 报错
    db.execute(sql`
      SELECT (mpg.create_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(SUM(CASE
          WHEN mpg.action_status = ${BAG_ACTION.cloudSend}
            AND mpg.source_id != ${BAG_SOURCE.mall}
            AND mpg.source_id != ${BAG_SOURCE.diamondMall}
            AND mpg.source_id != ${BAG_SOURCE.give}
          THEN mg.recovery_price ELSE 0 END), 0) AS sum_recovery_price,
        COALESCE(SUM(CASE
          WHEN mpg.action_status IN (${bagInHandStatuses})
            AND mpg.source_id != ${BAG_SOURCE.mall}
            AND mpg.source_id != ${BAG_SOURCE.diamondMall}
            AND mpg.source_id != ${BAG_SOURCE.give}
          THEN mg.cost_price ELSE 0 END), 0) AS sum_bag_price,
        COALESCE(SUM(CASE WHEN mpg.action_status = ${BAG_ACTION.marketBuyout} THEN mg.recovery_price ELSE 0 END), 0) AS sum_market_price
      FROM mh_prize_bag AS mpg
      LEFT JOIN mh_user AS mu ON mu.uid = mpg.uid
      LEFT JOIN mh_goods AS mg ON mpg.goods_id = mg.goods_id
      WHERE mu.user_identity = ${COMMON_USER}
        AND mpg.source_id != ${BAG_SOURCE.mall}
        AND (mpg.create_time AT TIME ZONE ${tz})::date::text IN (${dateList})
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT (rprl.create_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(SUM(rprl.money), 0) AS redpacket_sum_price
      FROM mh_red_packet_receive_log AS rprl
      LEFT JOIN mh_red_packet AS rp ON rprl.red_packet_id = rp.red_packet_id
      LEFT JOIN mh_user AS u ON rp.uid = u.uid
      LEFT JOIN mh_user AS mu ON rprl.uid = mu.uid
      WHERE mu.user_identity = ${COMMON_USER}
        AND (u.user_identity = 1 OR u.user_identity = 2)
        AND (rprl.create_time AT TIME ZONE ${tz})::date::text IN (${dateList})
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT (input_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(SUM(price), 0) AS reimbursement
      FROM mh_reimbursement
      WHERE status = ${STATUS_NORMAL}
        AND (input_time AT TIME ZONE ${tz})::date::text IN (${dateList})
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT (mm.buy_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(SUM(handling_fee), 0) AS market_commission
      FROM mh_market AS mm
      LEFT JOIN mh_user AS mu ON mu.uid = mm.sale_uid
      WHERE mm.status = 1
        AND mu.user_identity = ${COMMON_USER}
        AND (mm.buy_time AT TIME ZONE ${tz})::date::text IN (${dateList})
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT (mps.process_time AT TIME ZONE ${tz})::date::text AS date,
        (COALESCE(SUM(mps.total_cost), 0) - COALESCE(SUM(mps.price), 0)) AS sum_pending_sale_commission
      FROM mh_pending_sale AS mps
      LEFT JOIN mh_user AS mu ON mu.uid = mps.sale_uid
      WHERE mps.status IN (${pendingStatuses})
        AND mu.user_identity = ${COMMON_USER}
        AND (mps.process_time AT TIME ZONE ${tz})::date::text IN (${dateList})
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT (mkc.create_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(SUM(mkc.integral), 0) AS king_commission
      FROM mh_king_commission AS mkc
      LEFT JOIN mh_user AS mu ON mkc.receive_uid = mu.uid
      WHERE mu.user_identity = ${COMMON_USER}
        AND (mkc.create_time AT TIME ZONE ${tz})::date::text IN (${dateList})
      GROUP BY 1
    `),
    // 旧逻辑仅 APP_NAME=hxyf 时排除 3/4/5；魂限环境不排除
    process.env.APP_NAME === 'hxyf'
      ? db.execute(sql`
          SELECT (create_time AT TIME ZONE ${tz})::date::text AS date,
            COALESCE(SUM(price), 0) AS consumption
          FROM mh_consumption
          WHERE status = ${STATUS_NORMAL}
            AND consumption_id NOT IN (3, 4, 5)
            AND (create_time AT TIME ZONE ${tz})::date::text IN (${dateList})
          GROUP BY 1
        `)
      : db.execute(sql`
          SELECT (create_time AT TIME ZONE ${tz})::date::text AS date,
            COALESCE(SUM(price), 0) AS consumption
          FROM mh_consumption
          WHERE status = ${STATUS_NORMAL}
            AND (create_time AT TIME ZONE ${tz})::date::text IN (${dateList})
          GROUP BY 1
        `),
    db.execute(sql`
      SELECT (mbcl.create_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(
          SUM(CASE WHEN mbcl.type = 1 AND mbcl.source_id IN (${giveBoxSources}) THEN mbcl.num ELSE 0 END)
          - SUM(CASE WHEN mbcl.type = 2 AND mbcl.source_id = ${BOX_COIN_LOG.activitySend} THEN mbcl.num ELSE 0 END)
        , 0) AS sum_box_coin
      FROM mh_box_coin_log AS mbcl
      LEFT JOIN mh_user AS mu ON mu.uid = mbcl.uid
      WHERE mu.user_identity = ${COMMON_USER}
        AND (mbcl.create_time AT TIME ZONE ${tz})::date::text IN (${dateList})
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT (mro.create_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(SUM(mro.bet_amount), 0) AS sum_game_coin,
        COALESCE(SUM(mro.cashout_amount), 0) AS rocket_cashout_amount
      FROM mh_rocket_order AS mro
      LEFT JOIN mh_user AS mu ON mu.uid = mro.uid
      WHERE mu.user_identity = ${COMMON_USER}
        AND (mro.create_time AT TIME ZONE ${tz})::date::text IN (${dateList})
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT (uro.pay_time AT TIME ZONE ${tz})::date::text AS date,
        COALESCE(SUM(uro.gift_options), 0) AS recharge_gift_integral
      FROM mh_user_recharge_order AS uro
      LEFT JOIN mh_user AS mu ON mu.uid = uro.uid
      WHERE mu.user_identity = ${COMMON_USER}
        AND (uro.pay_time AT TIME ZONE ${tz})::date::text IN (${dateList})
      GROUP BY 1
    `),
  ])

  const byDate = <T extends Record<string, unknown>>(rows: { rows: unknown[] }) => {
    const map: Record<string, T> = {}
    for (const row of rows.rows as T[]) {
      map[dateKey(row.date)] = row
    }
    return map
  }

  const pingTaiByDate = byDate<{ give_sum_integral: unknown, season_reward: unknown, milk_subsidy: unknown }>(pingTaiRows)
  const giveBagByDate = byDate<{ sum_recovery_price: unknown, sum_bag_price: unknown, sum_market_price: unknown }>(giveBagRows)
  const redPacketByDate = byDate<{ redpacket_sum_price: unknown }>(redPacketRows)
  const reimbursementByDate = byDate<{ reimbursement: unknown }>(reimbursementRows)
  const marketCommissionByDate = byDate<{ market_commission: unknown }>(marketCommissionRows)
  const pendingSaleByDate = byDate<{ sum_pending_sale_commission: unknown }>(pendingSaleRows)
  const kingCommissionByDate = byDate<{ king_commission: unknown }>(kingCommissionRows)
  const consumptionByDate = byDate<{ consumption: unknown }>(consumptionRows)
  const boxCoinByDate = byDate<{ sum_box_coin: unknown }>(boxCoinRows)
  const rocketByDate = byDate<{ sum_game_coin: unknown, rocket_cashout_amount: unknown }>(rocketRows)
  const rechargeGiftByDate = byDate<{ recharge_gift_integral: unknown }>(rechargeGiftRows)

  const marketHandlingCharge = await getMarketHandlingCharge()
  const result: Record<string, number> = {}
  for (const item of dates) {
    const pingTai = pingTaiByDate[item]
    const giveBag = giveBagByDate[item]
    const redPacket = redPacketByDate[item]
    const reimbursement = reimbursementByDate[item]
    const consumption = consumptionByDate[item]
    const marketCommission = marketCommissionByDate[item]
    const pendingSaleCommission = pendingSaleByDate[item]
    const kingCommission = kingCommissionByDate[item]
    const boxCoin = boxCoinByDate[item]
    const gameBox = rocketByDate[item]
    const userRecharge = rechargeGiftByDate[item]

    result[item] =
      num(pingTai?.give_sum_integral) +
      num(pingTai?.season_reward) +
      num(pingTai?.milk_subsidy) +
      num(boxCoin?.sum_box_coin) +
      num(giveBag?.sum_recovery_price) +
      num(giveBag?.sum_bag_price) +
      num(giveBag?.sum_market_price) * marketHandlingCharge +
      num(reimbursement?.reimbursement) +
      num(consumption?.consumption) +
      num(redPacket?.redpacket_sum_price) +
      num(gameBox?.rocket_cashout_amount) +
      num(userRecharge?.recharge_gift_integral) +
      num(kingCommission?.king_commission) -
      num(gameBox?.sum_game_coin) -
      num(marketCommission?.market_commission) -
      num(pendingSaleCommission?.sum_pending_sale_commission)
  }
  return result
}
