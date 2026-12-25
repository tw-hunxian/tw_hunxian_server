import { sql } from 'drizzle-orm'
import { bigint, integer, pgTable, smallint, timestamp, varchar, text } from 'drizzle-orm/pg-core'

// 统计页用到的表（库已迁移，仅补 Drizzle，只读）

export const mhSoulOrder = pgTable('mh_soul_order', {
  soulOrderId: bigint('soul_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_soul_order_soul_order_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  orderNo: varchar('order_no', { length: 64 }).notNull().default(''),
  tradeNo: varchar('trade_no', { length: 64 }).notNull().default(''),
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 分
  isPay: smallint('is_pay').notNull().default(0),
  payTime: timestamp('pay_time', { withTimezone: true }),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhSysGoodsGiveLog = pgTable('mh_sys_goods_give_log', {
  sysGoodsGiveLogId: bigint('sys_goods_give_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_sys_goods_give_log_sys_goods_give_log_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  prizeBagId: bigint('prize_bag_id', { mode: 'number' }).notNull().default(0),
  adminId: bigint('admin_id', { mode: 'number' }).notNull().default(0),
  remark: text('remark'),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhMilkSubsidyRewardReceiveRecords = pgTable('mh_milk_subsidy_reward_receive_records', {
  milkSubsidyRewardReceiveId: bigint('milk_subsidy_reward_receive_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_milk_subsidy_reward_receive_records_milk_subsidy_reward_receive_id_seq'::regclass)`),
  milkSubsidyRecordId: bigint('milk_subsidy_record_id', { mode: 'number' }).notNull().default(0),
  playType: smallint('play_type').notNull().default(0),
  rewardValue: varchar('reward_value', { length: 60 }).notNull().default(''), // 商品 id 等，按 reward_type
  num: integer('num').notNull().default(0),
  status: smallint('status').notNull().default(0),
  customData: text('custom_data'),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhSeasonReward = pgTable('mh_season_reward', {
  seasonRewardId: bigint('season_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_season_reward_season_reward_id_seq'::regclass)`),
  integral: bigint('integral', { mode: 'number' }).notNull().default(0), // 分
  boxCoin: bigint('box_coin', { mode: 'number' }).notNull().default(0), // 分
  status: smallint('status').notNull().default(0),
})

export const mhSeasonRewardReceiveRecord = pgTable('mh_season_reward_receive_record', {
  seasonRewardReceiveId: bigint('season_reward_receive_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_season_reward_receive_record_season_reward_receive_id_seq'::regclass)`),
  seasonRewardId: bigint('season_reward_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})
