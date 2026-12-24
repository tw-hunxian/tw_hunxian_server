import { sql } from 'drizzle-orm'
import { bigint, integer, numeric, pgTable, smallint, text, timestamp, varchar } from 'drizzle-orm/pg-core'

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
  actionStatus: smallint('action_status'), // 0正常 1保险箱 2分解 4实体发货 5未拆箱 7盲盒商品等
  actionTime: timestamp('action_time', { withTimezone: true }),
  customData: text('custom_data'),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 用户收货地址（线上表已有，仅补 Drizzle）
export const mhAddress = pgTable('mh_address', {
  addressId: bigint('address_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_address_address_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  username: varchar('username', { length: 64 }).notNull().default(''),
  phone: varchar('phone', { length: 32 }).notNull().default(''),
  cityId: bigint('city_id', { mode: 'number' }).notNull().default(0),
  city: varchar('city', { length: 64 }).notNull().default(''),
  districtId: bigint('district_id', { mode: 'number' }).notNull().default(0),
  district: varchar('district', { length: 64 }).notNull().default(''),
  detail: varchar('detail', { length: 255 }).notNull().default(''),
  isDefault: smallint('is_default').notNull().default(0), // 1默认
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 发货运费订单
export const mhShippingOrder = pgTable('mh_shipping_order', {
  shippingOrderId: bigint('shipping_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_shipping_order_shipping_order_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  orderNo: varchar('order_no', { length: 64 }).notNull().default(''),
  isPay: smallint('is_pay').notNull().default(0),
  payChannel: varchar('pay_channel', { length: 16 }).notNull().default(''),
  totalPrice: bigint('total_price', { mode: 'number' }).notNull().default(0), // 分
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 现金应付，分
  integral: bigint('integral', { mode: 'number' }).notNull().default(0), // 平台币，分
  invoiceType: smallint('invoice_type').notNull().default(0),
  invoiceValue: varchar('invoice_value', { length: 255 }).notNull().default(''),
  userName: varchar('user_name', { length: 64 }).notNull().default(''),
  userPhone: varchar('user_phone', { length: 32 }).notNull().default(''),
  userAddress: varchar('user_address', { length: 255 }).notNull().default(''),
  tradeNo: varchar('trade_no', { length: 64 }).notNull().default(''),
  platformNo: varchar('platform_no', { length: 64 }).notNull().default(''),
  payTime: timestamp('pay_time', { withTimezone: true }),
  isFailed: smallint('is_failed').notNull().default(0),
  failedDesc: varchar('failed_desc', { length: 255 }).notNull().default(''),
  isRefund: smallint('is_refund').notNull().default(0),
  refundTime: timestamp('refund_time', { withTimezone: true }),
  issueInvoice: smallint('issue_invoice').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 发货订单商品行
export const mhShippingOrderGoods = pgTable('mh_shipping_order_goods', {
  shippingOrderGoodsId: bigint('shipping_order_goods_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_shipping_order_goods_shipping_order_goods_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  shippingOrderId: bigint('shipping_order_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  num: integer('num').notNull().default(0),
  isSend: smallint('is_send').notNull().default(0),
  isReceive: smallint('is_receive').notNull().default(0),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 快递公司（线上已有，仅补 Drizzle；C 端列表取 name）
export const mhExpress = pgTable('mh_express', {
  expressId: bigint('express_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_express_express_id_seq'::regclass)`),
  name: varchar('name', { length: 64 }).notNull().default(''),
  weigh: integer('weigh').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 发货物流单
export const mhShippingOrderExpress = pgTable('mh_shipping_order_express', {
  shippingOrderExpressId: bigint('shipping_order_express_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_shipping_order_express_shipping_order_express_id_seq'::regclass)`),
  shippingOrderId: bigint('shipping_order_id', { mode: 'number' }).notNull().default(0),
  expressId: bigint('express_id', { mode: 'number' }).notNull().default(0),
  expressNo: varchar('express_no', { length: 64 }).notNull().default(''),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 发货物流单 ↔ 订单商品行
export const mhShippingOrderExpressGoods = pgTable('mh_shipping_order_express_goods', {
  shippingOrderExpressGoodsId: bigint('shipping_order_express_goods_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_shipping_order_express_goods_shipping_order_express_goods_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  shippingOrderExpressId: bigint('shipping_order_express_id', { mode: 'number' }).notNull().default(0),
  shippingOrderId: bigint('shipping_order_id', { mode: 'number' }).notNull().default(0),
  shippingOrderGoodsId: bigint('shipping_order_goods_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  num: integer('num').notNull().default(0),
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

export const mhTouchPrize = pgTable('mh_touch_prize', {
  touchPrizeId: bigint('touch_prize_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_touch_prize_touch_prize_id_seq'::regclass)`),
  touchId: bigint('touch_id', { mode: 'number' }).notNull(),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull(),
  touchNum: integer('touch_num').notNull().default(0), // 0–10 碰档
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhTouchGame = pgTable('mh_touch_game', {
  touchGameId: bigint('touch_game_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_touch_game_touch_game_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull(),
  orderId: bigint('order_id', { mode: 'number' }).notNull(),
  touchId: bigint('touch_id', { mode: 'number' }).notNull(),
  wishDigit: integer('wish_digit').notNull().default(0), // 0未许愿 1–11
  touchNum: integer('touch_num').notNull().default(0), // 已碰对数
  cardNum: integer('card_num').notNull().default(0), // 可拆包次数
  isEnd: smallint('is_end').notNull().default(0), // 0进行中 1结束
  endTime: timestamp('end_time', { withTimezone: true }),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhTouchGameRecord = pgTable('mh_touch_game_record', {
  touchGameRecordId: bigint('touch_game_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_touch_game_record_touch_game_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull(),
  touchGameId: bigint('touch_game_id', { mode: 'number' }).notNull(),
  touchNum: integer('touch_num').notNull().default(0), // 牌面 1–11
  sortNum: integer('sort_num').notNull().default(0), // 宫格 1–9
  isTouch: smallint('is_touch').notNull().default(0), // 0未碰 1已碰
  mark: varchar('mark', { length: 64 }).notNull().default(''), // smallerId-largerId
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhTouchOrder = pgTable('mh_touch_order', {
  touchOrderId: bigint('touch_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_touch_order_touch_order_id_seq'::regclass)`),
  orderId: bigint('order_id', { mode: 'number' }).notNull(),
  uid: bigint('uid', { mode: 'number' }).notNull(),
  nickname: varchar('nickname', { length: 64 }),
  avatar: varchar('avatar', { length: 255 }),
  touchId: bigint('touch_id', { mode: 'number' }).notNull(),
  touchPrizeId: bigint('touch_prize_id', { mode: 'number' }).notNull(),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull(),
  sortNum: bigint('sort_num', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  // 现库无 update_time（旧 PHP 插入也不写），勿加，否则 insert 会带该列报 42703
})

// DIY 奖池条目（对齐 DiyModel / mh_diy）
export const mhDiy = pgTable('mh_diy', {
  diyId: bigint('diy_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_diy_diy_id_seq'::regclass)`),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  isRelease: smallint('is_release').notNull().default(0), // 0下架 1上架
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// DIY 抽奖子单（对齐 DiyOrderModel / mh_diy_order）
export const mhDiyOrder = pgTable('mh_diy_order', {
  diyOrderId: bigint('diy_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_diy_order_diy_order_id_seq'::regclass)`),
  orderId: bigint('order_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  nickname: varchar('nickname', { length: 64 }),
  avatar: varchar('avatar', { length: 255 }),
  diyId: bigint('diy_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  isWishGoods: smallint('is_wish_goods').notNull().default(0), // 0保底 1心仪
  probability: numeric('probability', { precision: 10, scale: 2, mode: 'number' }).notNull().default(0), // 展示概率%
  createTime: timestamp('create_time', { withTimezone: true }),
  // 现库/旧插入不写 update_time
})

// 商品盲盒奖池（goods_type=4 的盒子内赏品）
export const mhGoodsBoxPrize = pgTable('mh_goods_box_prize', {
  goodsBoxPrizeId: bigint('goods_box_prize_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_goods_box_prize_goods_box_prize_id_seq'::regclass)`),
  goodsBoxId: bigint('goods_box_id', { mode: 'number' }).notNull(), // 盒子商品 goods_id
  goodsId: bigint('goods_id', { mode: 'number' }).notNull(),
  level: integer('level').notNull().default(0),
  probability: integer('probability').notNull().default(0), // 最小 0.001%，存整数权重
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 用户开盲盒记录
export const mhUserOpenGoodsBoxRecords = pgTable('mh_user_open_goods_box_records', {
  openGoodsBoxRecordsId: bigint('open_goods_box_records_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_open_goods_box_records_open_goods_box_records_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull(),
  prizeBagId: bigint('prize_bag_id', { mode: 'number' }).notNull(),
  mainOrderId: bigint('main_order_id', { mode: 'number' }).notNull().default(0),
  extendId: bigint('extend_id', { mode: 'number' }).notNull().default(0), // 子单或领取记录 id
  sourceId: smallint('source_id').notNull().default(0),
  goodsBoxId: bigint('goods_box_id', { mode: 'number' }).notNull(),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull(), // 开出的商品
  customData: text('custom_data'),
  openType: smallint('open_type').notNull().default(0), // 0手动 1自动
  createTime: timestamp('create_time', { withTimezone: true }),
})
