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
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhReimbursement = pgTable('mh_reimbursement', {
  reimbursementId: bigint('reimbursement_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_reimbursement_reimbursement_id_seq'::regclass)`),
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 分
  status: smallint('status').notNull().default(0), // 0 正常
  inputTime: timestamp('input_time', { withTimezone: true }),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhConsumption = pgTable('mh_consumption', {
  consumptionId: bigint('consumption_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_consumption_consumption_id_seq'::regclass)`),
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 分
  remarks: text('remarks'),
  status: smallint('status').notNull().default(0), // 0 正常
  createTime: timestamp('create_time', { withTimezone: true }),
})
