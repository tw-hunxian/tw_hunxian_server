import { sql } from 'drizzle-orm'
import { bigint, integer, pgTable, smallint, timestamp, varchar, date, text } from 'drizzle-orm/pg-core'

// 后台首页看板用到的表（库已迁移，仅补 Drizzle，只读）

export const mhRocketOrder = pgTable('mh_rocket_order', {
  rocketOrderId: bigint('rocket_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_rocket_order_rocket_order_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  rocketId: bigint('rocket_id', { mode: 'number' }).notNull().default(0),
  betAmount: bigint('bet_amount', { mode: 'number' }).notNull().default(0), // 分
  cashoutAmount: bigint('cashout_amount', { mode: 'number' }).notNull().default(0), // 分
  isCashout: smallint('is_cashout').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhUserRechargeOrder = pgTable('mh_user_recharge_order', {
  userRechargeOrderId: bigint('user_recharge_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_recharge_order_user_recharge_order_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  orderNo: varchar('order_no', { length: 64 }).notNull().default(''),
  tradeNo: varchar('trade_no', { length: 64 }).notNull().default(''), // 第三方交易号
  sourceId: integer('source_id').notNull().default(0), // 1 储值
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 分
  giftOptions: bigint('gift_options', { mode: 'number' }).notNull().default(0), // 充值赠送，分
  isPay: smallint('is_pay').notNull().default(0),
  issueInvoice: smallint('issue_invoice').notNull().default(0), // 0否 1是
  invoiceType: smallint('invoice_type').notNull().default(0), // 1邮箱 2手机条码 3捐赠
  invoiceValue: varchar('invoice_value', { length: 255 }).notNull().default(''),
  payTime: timestamp('pay_time', { withTimezone: true }),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhDailyStatisticsBalance = pgTable('mh_daily_statistics_balance', {
  dailyStatisticsBalanceId: bigint('daily_statistics_balance_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_daily_statistics_balance_daily_statistics_balance_id_seq'::regclass)`),
  date: date('date'), // 业务日 YYYY-MM-DD
  sumIntegral: bigint('sum_integral', { mode: 'number' }).notNull().default(0),
  sumBoxCoin: bigint('sum_box_coin', { mode: 'number' }).notNull().default(0),
  sumGameCoin: bigint('sum_game_coin', { mode: 'number' }).notNull().default(0),
  sumSoulCoins: bigint('sum_soul_coins', { mode: 'number' }).notNull().default(0),
  sumBagPrice: bigint('sum_bag_price', { mode: 'number' }).notNull().default(0),
  sumSendOrderBagPrice: bigint('sum_send_order_bag_price', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 历史盈亏日汇总（库应已 pgloader 迁入，仅补 Drizzle）
export const mhDailyStatistics = pgTable('mh_daily_statistics', {
  statisticsId: bigint('statistics_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_daily_statistics_statistics_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  date: varchar('date', { length: 10 }).notNull().default(''), // YYYY-MM-DD，与旧 char(10) 字符串比较一致
  rechargeSumIntegral: bigint('recharge_sum_integral', { mode: 'number' }).notNull().default(0),
  rechargeIntegral: bigint('recharge_integral', { mode: 'number' }).notNull().default(0),
  mallSumPrice: bigint('mall_sum_price', { mode: 'number' }).notNull().default(0),
  mallSumIntegral: bigint('mall_sum_integral', { mode: 'number' }).notNull().default(0),
  sumIntegral: bigint('sum_integral', { mode: 'number' }).notNull().default(0),
  sumBoxCoin: bigint('sum_box_coin', { mode: 'number' }).notNull().default(0),
  sumGameCoin: bigint('sum_game_coin', { mode: 'number' }).notNull().default(0),
  rocketCashoutAmount: bigint('rocket_cashout_amount', { mode: 'number' }).notNull().default(0),
  sumCash: bigint('sum_cash', { mode: 'number' }).notNull().default(0),
  totalPrice: bigint('total_price', { mode: 'number' }).notNull().default(0),
  sumRecoveryPrice: bigint('sum_recovery_price', { mode: 'number' }).notNull().default(0),
  sumBagPrice: bigint('sum_bag_price', { mode: 'number' }).notNull().default(0),
  activityCostPrice: bigint('activity_cost_price', { mode: 'number' }).notNull().default(0),
  activityRecoveryPrice: bigint('activity_recovery_price', { mode: 'number' }).notNull().default(0),
  pointsGoodsCostPrice: bigint('points_goods_cost_price', { mode: 'number' }).notNull().default(0),
  pointsGoodsRecoveryPrice: bigint('points_goods_recovery_price', { mode: 'number' }).notNull().default(0),
  monopolyGoodsPrice: bigint('monopoly_goods_price', { mode: 'number' }).notNull().default(0),
  monopolyGoodsRecoveryPrice: bigint('monopoly_goods_recovery_price', { mode: 'number' }).notNull().default(0),
  gameCoinGoodsPrice: bigint('game_coin_goods_price', { mode: 'number' }).notNull().default(0),
  sumBoxPrice: bigint('sum_box_price', { mode: 'number' }).notNull().default(0),
  kingCommission: bigint('king_commission', { mode: 'number' }).notNull().default(0),
  giveSumIntegral: bigint('give_sum_integral', { mode: 'number' }).notNull().default(0),
  giveSumBoxCoin: bigint('give_sum_box_coin', { mode: 'number' }).notNull().default(0),
  seasonReward: bigint('season_reward', { mode: 'number' }).notNull().default(0),
  seasonRewardBoxCoin: bigint('season_reward_box_coin', { mode: 'number' }).notNull().default(0),
  redpacketSumPrice: bigint('redpacket_sum_price', { mode: 'number' }).notNull().default(0),
  redpacketSumBoxCoin: bigint('redpacket_sum_box_coin', { mode: 'number' }).notNull().default(0),
  milkSubsidy: bigint('milk_subsidy', { mode: 'number' }).notNull().default(0),
  milkSubsidyBoxCoin: bigint('milk_subsidy_box_coin', { mode: 'number' }).notNull().default(0),
  sumMilkSubsidyGoodsPrice: bigint('sum_milk_subsidy_goods_price', { mode: 'number' }).notNull().default(0),
  sumMarketPrice: bigint('sum_market_price', { mode: 'number' }).notNull().default(0),
  sumPendingSalePrice: bigint('sum_pending_sale_price', { mode: 'number' }).notNull().default(0),
  sumMarketCommission: bigint('sum_market_commission', { mode: 'number' }).notNull().default(0),
  sumPendingSaleCommission: bigint('sum_pending_sale_commission', { mode: 'number' }).notNull().default(0),
  totalProfit: bigint('total_profit', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhMarket = pgTable('mh_market', {
  marketId: bigint('market_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_market_market_id_seq'::regclass)`),
  saleUid: bigint('sale_uid', { mode: 'number' }).notNull().default(0),
  handlingFee: bigint('handling_fee', { mode: 'number' }).notNull().default(0), // 分
  status: smallint('status').notNull().default(0), // 1 已售
  buyTime: timestamp('buy_time', { withTimezone: true }),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhPendingSale = pgTable('mh_pending_sale', {
  pendingId: bigint('pending_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_pending_sale_pending_id_seq'::regclass)`),
  saleUid: bigint('sale_uid', { mode: 'number' }).notNull().default(0),
  totalCost: bigint('total_cost', { mode: 'number' }).notNull().default(0), // 分
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 分
  status: smallint('status').notNull().default(0), // 1通过 4交易中 5成功
  processTime: timestamp('process_time', { withTimezone: true }),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhRedPacket = pgTable('mh_red_packet', {
  redPacketId: bigint('red_packet_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_red_packet_red_packet_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhRedPacketReceiveLog = pgTable('mh_red_packet_receive_log', {
  redPacketReceiveLogId: bigint('red_packet_receive_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_red_packet_receive_log_red_packet_receive_log_id_seq'::regclass)`),
  redPacketId: bigint('red_packet_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  money: bigint('money', { mode: 'number' }).notNull().default(0), // 分
  coinType: smallint('coin_type').notNull().default(0), // 1平台币 3盲盒币（库已有列）
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhReimbursement = pgTable('mh_reimbursement', {
  rbsId: bigint('rbs_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_reimbursement_rbs_id_seq'::regclass)`),
  input: varchar('input', { length: 60 }).notNull().default(''), // 用途
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 分
  textarea: varchar('textarea', { length: 60 }).notNull().default(''), // 说明
  status: smallint('status').notNull().default(0), // 0正常 1软删
  inputTime: timestamp('input_time', { withTimezone: true }), // 报销时间
  updateTime: timestamp('update_time', { withTimezone: true }),
  createUser: bigint('create_user', { mode: 'number' }).notNull().default(0), // admin_id
  updateUser: bigint('update_user', { mode: 'number' }).notNull().default(0), // admin_id
})

export const mhConsumption = pgTable('mh_consumption', {
  consumptionId: bigint('consumption_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_consumption_consumption_id_seq'::regclass)`),
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 分
  remarks: text('remarks'),
  status: smallint('status').notNull().default(0), // 0 正常
  createTime: timestamp('create_time', { withTimezone: true }),
})
