import { sql } from 'drizzle-orm'
import { bigint, integer, pgTable, smallint, text, timestamp, varchar } from 'drizzle-orm/pg-core'

// 赏袋相关表：字段对齐 Neon test_hunxian 现库（pgloader 自 MySQL）

export const mhPrizeBag = pgTable('mh_prize_bag', {
  prizeBagId: bigint('prize_bag_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_prize_bag_prize_bag_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull(),
  orderId: bigint('order_id', { mode: 'number' }),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull(),
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 分
  costPrice: bigint('cost_price', { mode: 'number' }).notNull().default(0), // 分
  recoveryPrice: bigint('recovery_price', { mode: 'number' }).notNull().default(0), // 分
  sourceId: integer('source_id').notNull().default(0),
  actionStatus: smallint('action_status'), // 0正常 1保险箱 5未拆箱 7盲盒商品等
  actionTime: timestamp('action_time', { withTimezone: true }),
  customData: text('custom_data'),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhCasingOrder = pgTable('mh_casing_order', {
  casingOrderId: bigint('casing_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_casing_order_casing_order_id_seq'::regclass)`),
  orderId: bigint('order_id', { mode: 'number' }).notNull(),
  uid: bigint('uid', { mode: 'number' }).notNull(),
  nickname: varchar('nickname', { length: 64 }),
  avatar: varchar('avatar', { length: 255 }),
  casingId: bigint('casing_id', { mode: 'number' }).notNull(),
  casingPrizeId: bigint('casing_prize_id', { mode: 'number' }).notNull(),
  casingBoxPrizeId: bigint('casing_box_prize_id', { mode: 'number' }),
  prizeBagId: bigint('prize_bag_id', { mode: 'number' }).notNull(),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull(),
  attrType: smallint('attr_type').notNull(), // 1商品 2箱子
  attrValue: bigint('attr_value', { mode: 'number' }).notNull(),
  isUnbox: smallint('is_unbox'), // 0未拆 1已拆
  sortNum: bigint('sort_num', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhCasingBox = pgTable('mh_casing_box', {
  casingBoxId: bigint('casing_box_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_casing_box_casing_box_id_seq'::regclass)`),
  casingId: bigint('casing_id', { mode: 'number' }).notNull(),
  name: varchar('name', { length: 128 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  status: smallint('status'), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhCasingPrize = pgTable('mh_casing_prize', {
  casingPrizeId: bigint('casing_prize_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_casing_prize_casing_prize_id_seq'::regclass)`),
  casingId: bigint('casing_id', { mode: 'number' }).notNull(),
  attrType: smallint('attr_type').notNull(), // 1商品 2箱子
  attrValue: bigint('attr_value', { mode: 'number' }).notNull(),
  level: integer('level').notNull().default(0),
  probability: integer('probability').notNull().default(0),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhCasingBoxPrize = pgTable('mh_casing_box_prize', {
  casingBoxPrizeId: bigint('casing_box_prize_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_casing_box_prize_casing_box_prize_id_seq'::regclass)`),
  casingId: bigint('casing_id', { mode: 'number' }).notNull().default(0),
  casingBoxId: bigint('casing_box_id', { mode: 'number' }).notNull(),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull(),
  level: integer('level').notNull().default(0),
  probability: integer('probability').notNull().default(0),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})
