import { sql } from 'drizzle-orm'
import { bigint, integer, pgTable, smallint, text, timestamp, varchar } from 'drizzle-orm/pg-core'

// 首页未迁移接口涉及的补充表定义；字段类型严格遵循 migration-field-types.mdc（tinyint -> smallint，datetime 可空无默认）

export const mhVisitorRecords = pgTable('mh_visitor_records', {
  visitorRecordId: bigint('visitor_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_visitor_records_visitor_record_id_seq'::regclass)`),
  ip: varchar('ip', { length: 64 }).notNull().default(''),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhAd = pgTable('mh_ad', {
  adId: bigint('ad_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_ad_ad_id_seq'::regclass)`),
  platform: varchar('platform', { length: 32 }).notNull().default('all'),
  title: varchar('title', { length: 128 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  attrType: smallint('attr_type').notNull().default(1), // 1广告 2优惠券 3无限 4一番 5闯关 6箱子 7钥匙 8魔王 9对对碰 10刮刮 11资讯 100全部玩法
  attrValue: text('attr_value').notNull().default(''),
  newUser: smallint('new_user').notNull().default(0), // 1新用户专享 0全部用户
  weigh: integer('weigh').notNull().default(0),
  isRelease: smallint('is_release').notNull().default(1), // 1上架 0下架
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhAdCouponReceiveLog = pgTable('mh_ad_coupon_receive_log', {
  adCouponReceiveLogId: bigint('ad_coupon_receive_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_ad_coupon_receive_log_ad_coupon_receive_log_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  adId: bigint('ad_id', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhCoupon = pgTable('mh_coupon', {
  couponId: bigint('coupon_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_coupon_coupon_id_seq'::regclass)`),
  name: varchar('name', { length: 128 }).notNull().default(''),
  attrType: smallint('attr_type').notNull().default(1), // 1满减 2折扣
  attrValue: integer('attr_value').notNull().default(0), // 满减时单位分
  minPrice: integer('min_price').notNull().default(0), // 最低消费，单位分
  expireType: smallint('expire_type').notNull().default(0), // 1按天过期
  expireDay: integer('expire_day').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhUserCoupons = pgTable('mh_user_coupons', {
  userCouponId: bigint('user_coupon_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_coupons_user_coupon_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  couponId: bigint('coupon_id', { mode: 'number' }).notNull().default(0),
  expireTime: bigint('expire_time', { mode: 'number' }).notNull().default(0), // 秒级时间戳，0 表示永不过期
  sourceId: smallint('source_id').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0未使用 1已使用 2已过期
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhUserCouponsSourceRecord = pgTable('mh_user_coupons_source_record', {
  userCouponsSourceRecordId: bigint('user_coupons_source_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_coupons_source_record_user_coupons_source_record_id_seq'::regclass)`),
  userCouponId: bigint('user_coupon_id', { mode: 'number' }).notNull().default(0),
  sendUid: bigint('send_uid', { mode: 'number' }).notNull().default(0),
  receiveUid: bigint('receive_uid', { mode: 'number' }).notNull().default(0),
  couponId: bigint('coupon_id', { mode: 'number' }).notNull().default(0),
  sourceId: smallint('source_id').notNull().default(0),
  introduce: varchar('introduce', { length: 255 }).notNull().default(''),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhMonopoly = pgTable('mh_monopoly', {
  monopolyId: bigint('monopoly_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_monopoly_id_seq'::regclass)`),
  title: varchar('title', { length: 128 }).notNull().default(''),
  introduce: text('introduce').notNull().default(''),
  startTime: timestamp('start_time', { withTimezone: true }),
  endTime: timestamp('end_time', { withTimezone: true }),
  totalGrid: integer('total_grid').notNull().default(0),
  isLoop: smallint('is_loop').notNull().default(0),
  isRelease: smallint('is_release').notNull().default(1), // 1上架 0下架
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhMonopolyGrid = pgTable('mh_monopoly_grid', {
  monopolyGridId: bigint('monopoly_grid_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_grid_monopoly_grid_id_seq'::regclass)`),
  monopolyId: bigint('monopoly_id', { mode: 'number' }).notNull().default(0),
  gridNum: integer('grid_num').notNull().default(0),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
})

export const mhMonopolyGridConfig = pgTable('mh_monopoly_grid_config', {
  monopolyGridConfigId: bigint('monopoly_grid_config_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_grid_config_monopoly_grid_config_id_seq'::regclass)`),
  monopolyId: bigint('monopoly_id', { mode: 'number' }).notNull().default(0),
  gridNum: integer('grid_num').notNull().default(0),
  type: smallint('type').notNull().default(0), // 3积分 4余额 5商品 6优惠券 8无限赏 9其他金额
  value: integer('value').notNull().default(0),
  num: integer('num').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
})
