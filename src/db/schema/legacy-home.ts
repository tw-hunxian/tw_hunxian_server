import { sql } from 'drizzle-orm'
import { bigint, index, integer, numeric, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core'

// 按 tw_backend 的 MySQL mh_* 表结构转为 PostgreSQL（Neon + Drizzle）。
// 主键统一 bigint + 独立 sequence；无库级外键。
// 物理列名与 Neon 现库保持一致（下划线命名，与 MySQL 同名）；TS 属性名仍用驼峰，供业务代码引用。

export const mhConfig = pgTable('mh_config', {
  configId: bigint('config_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_config_id_seq'::regclass)`),
  name: varchar('name', { length: 64 }).notNull(),
  group: varchar('group', { length: 64 }).notNull().default(''), // 配置分组，如「基础配置」
  title: varchar('title', { length: 128 }).notNull().default(''),
  tip: varchar('tip', { length: 255 }).notNull().default(''),
  type: varchar('type', { length: 32 }).notNull().default(''),
  value: text('value').notNull().default(''),
  content: text('content'),
  extend: text('extend'),
}, t => [index('mh_config_name_idx').on(t.name)])

export const mhBanner = pgTable('mh_banner', {
  bannerId: bigint('banner_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_banner_id_seq'::regclass)`),
  positionId: integer('position_id').notNull().default(1),
  title: varchar('title', { length: 64 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  attrType: smallint('attr_type').notNull().default(0),
  attrValue: varchar('attr_value', { length: 255 }).notNull().default(''),
  channel: integer('channel').notNull().default(63),
  weigh: integer('weigh').notNull().default(0),
  isRelease: smallint('is_release').notNull().default(1),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_banner_pos_idx').on(t.positionId, t.isRelease, t.weigh)])

// 轮播图位置/分类
export const mhBannerPosition = pgTable('mh_banner_position', {
  bannerPositionId: bigint('banner_position_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_banner_position_id_seq'::regclass)`),
  positionTitle: varchar('position_title', { length: 64 }).notNull().default(''),
  weigh: integer('weigh').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhCategory = pgTable('mh_category', {
  categoryId: bigint('category_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_category_id_seq'::regclass)`),
  pid: smallint('pid').notNull().default(0), // 所属玩法编号，与旧库 mh_category.pid 一致，按值精确筛选
  name: varchar('name', { length: 32 }).notNull().default(''),
  icon: varchar('icon', { length: 255 }).notNull().default(''),
  weigh: integer('weigh').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_category_pid_idx').on(t.pid, t.status, t.weigh)])

// 文章表：用户协议（articleId=1）、隐私政策（articleId=2）等
export const mhArticle = pgTable('mh_article', {
  articleId: bigint('article_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_article_id_seq'::regclass)`),
  title: varchar('title', { length: 255 }).notNull().default(''),
  content: text('content').notNull().default(''),
  weigh: integer('weigh').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhUser = pgTable('mh_user', {
  uid: bigint('uid', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_uid_seq'::regclass)`),
  code: varchar('code', { length: 16 }).notNull().default(''), // 对外展示 ID，唯一
  inviteCode: varchar('invite_code', { length: 16 }).notNull().default(''), // 邀请码，唯一
  pid: bigint('pid', { mode: 'number' }).notNull().default(0), // 邀请人 uid，0 表示无
  phone: varchar('phone', { length: 32 }).notNull().default(''),
  email: varchar('email', { length: 128 }).notNull().default(''), // 绑定邮箱
  areaCode: varchar('area_code', { length: 8 }).notNull().default(''), // 886 台湾 / 852 香港
  nickname: varchar('nickname', { length: 64 }).notNull().default(''),
  avatar: varchar('avatar', { length: 255 }).notNull().default(''),
  vipLevel: integer('vip_level').notNull().default(0),
  integral: bigint('integral', { mode: 'number' }).notNull().default(0), // 余额，单位分
  points: bigint('points', { mode: 'number' }).notNull().default(0), // 积分，单位分
  boxCoin: bigint('box_coin', { mode: 'number' }).notNull().default(0), // 盲盒币，单位分
  gameCoin: bigint('game_coin', { mode: 'number' }).notNull().default(0), // 游戏币，单位分
  soulCoins: bigint('soul_coins', { mode: 'number' }).notNull().default(0), // 灵魂币，单位分
  totalRecharge: bigint('total_recharge', { mode: 'number' }).notNull().default(0), // 累计充值，分；三方公证画像用
  userIdentity: smallint('user_identity').notNull().default(0),
  lastLoginIp: varchar('last_login_ip', { length: 64 }).notNull().default(''),
  ipAttribution: varchar('ip_attribution', { length: 64 }).notNull().default(''),
  gclid: varchar('gclid', { length: 255 }).notNull().default(''),
  gclidCreateTime: timestamp('gclid_create_time', { withTimezone: true }),
  firstExpenditureTime: timestamp('first_expenditure_time', { withTimezone: true }), // 首次消费时间，用于判断新用户
  status: smallint('status').notNull().default(0), // 0正常 1禁用，与旧库 UserModel::STATUS_NORMAL 一致
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [
  index('mh_user_phone_idx').on(t.phone),
  uniqueIndex('mh_user_code_uidx').on(t.code),
  uniqueIndex('mh_user_invite_code_uidx').on(t.inviteCode),
])

// 现库 mh_blacklist 无自增主键，主键语义为 phone（与旧库 BlacklistModel::primaryKey 一致）
export const mhBlacklist = pgTable('mh_blacklist', {
  phone: varchar('phone', { length: 32 }).notNull().default(''),
  createTime: timestamp('create_time', { withTimezone: true }),
}, t => [index('mh_blacklist_phone_idx').on(t.phone)])

export const mhGoods = pgTable('mh_goods', {
  goodsId: bigint('goods_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_goods_id_seq'::regclass)`),
  goodsCategoryId: bigint('goods_category_id', { mode: 'number' }).notNull().default(0), // 商品分类
  name: varchar('name', { length: 128 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 512 }).notNull().default(''), // Blob 完整 URL 可能较长
  bigPic: varchar('big_pic', { length: 512 }).notNull().default(''), // 详情大图
  detail: text('detail').notNull().default(''), // 商品详情
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 分
  costPrice: bigint('cost_price', { mode: 'number' }).notNull().default(0), // 分
  recoveryPrice: bigint('recovery_price', { mode: 'number' }).notNull().default(0), // 分
  goodsType: smallint('goods_type').notNull().default(1), // 0基础 4盒子等
  brand: varchar('brand', { length: 64 }).notNull().default(''),
  size: varchar('size', { length: 64 }).notNull().default(''),
  material: varchar('material', { length: 64 }).notNull().default(''),
  isPresale: smallint('is_presale').notNull().default(0), // 0否 1是
  isUsed: smallint('is_used').notNull().default(0), // 0未使用 1已使用
  playType: varchar('play_type', { length: 128 }).notNull().default(''), // 逗号分隔玩法键，对齐 GoodsModel::PALY_TYPE
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhGoodsCategory = pgTable('mh_goods_category', {
  goodsCategoryId: bigint('goods_category_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_goods_category_id_seq'::regclass)`),
  name: varchar('name', { length: 64 }).notNull().default(''),
  weigh: integer('weigh').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhRoll = pgTable('mh_roll', {
  rollId: bigint('roll_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_roll_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  title: varchar('title', { length: 64 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  insidePic: varchar('inside_pic', { length: 255 }).notNull().default(''), // 内部图
  startTime: timestamp('start_time', { withTimezone: true }),
  endTime: timestamp('end_time', { withTimezone: true }),
  attrType: smallint('attr_type').notNull().default(1), // 0无 1密码 2流水
  attrValue: varchar('attr_value', { length: 255 }).notNull().default(''), // 密码或流水门槛，详情接口不返回
  introduce: text('introduce').notNull().default(''), // 房间描述 / 官方富文本
  explain: varchar('explain', { length: 255 }).notNull().default(''), // 驳回说明
  isOfficial: smallint('is_official').notNull().default(0),
  isHome: smallint('is_home').notNull().default(0),
  isOpen: smallint('is_open').notNull().default(0), // 是否已开奖
  isRelease: smallint('is_release').notNull().default(1),
  isReject: smallint('is_reject').notNull().default(1),
  weigh: integer('weigh').notNull().default(0),
  openTime: timestamp('open_time', { withTimezone: true }), // 开奖时间
  prizeReturn: smallint('prize_return').notNull().default(0), // 1全部发放 2全部退回
  adminId: bigint('admin_id', { mode: 'number' }).notNull().default(0), // 后台操作人
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_roll_home_idx').on(t.isHome, t.isOpen, t.isRelease, t.isReject, t.status)])

export const mhRollPrize = pgTable('mh_roll_prize', {
  rollPrizeId: bigint('roll_prize_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_roll_prize_id_seq'::regclass)`),
  rollId: bigint('roll_id', { mode: 'number' }).notNull(),
  attrType: smallint('attr_type').notNull().default(1), // 1商品 2优惠券
  attrValue: bigint('attr_value', { mode: 'number' }).notNull().default(0),
  prizeLevel: integer('prize_level').notNull().default(0), // 奖品等级（后台配置）
  num: integer('num').notNull().default(1),
  weigh: integer('weigh').notNull().default(0), // 详情奖品排序
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_roll_prize_roll_idx').on(t.rollId, t.attrType)])

// 参与记录：详情热度 / is_join / join_num / 抽奖码 / 中奖
export const mhJoinRoll = pgTable('mh_join_roll', {
  joinRollId: bigint('join_roll_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_join_roll_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  rollId: bigint('roll_id', { mode: 'number' }).notNull().default(0),
  code: varchar('code', { length: 32 }).notNull().default(''), // 抽奖码
  isWinning: smallint('is_winning').notNull().default(0), // 0未中 1中奖
  winningData: text('winning_data').notNull().default(''), // JSON：[{roll_prize_id}]
  winningTime: timestamp('winning_time', { withTimezone: true }),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [
  index('mh_join_roll_uid_roll_idx').on(t.uid, t.rollId),
  index('mh_join_roll_roll_idx').on(t.rollId),
])

// 特殊身份用户每日创建 ROLL 房回收价额度（分）；无记录时回退 config user_quota
export const mhRollLimit = pgTable('mh_roll_limit', {
  rollLimitId: bigint('roll_limit_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_roll_limit_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  dailyLimitMoney: bigint('daily_limit_money', { mode: 'number' }).notNull().default(0), // 分
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 订单：流水校验 + 一番赏下单共用；字段对齐旧 OrderModel
export const mhOrder = pgTable('mh_order', {
  orderId: bigint('order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_order_id_seq'::regclass)`),
  orderNo: varchar('order_no', { length: 64 }).notNull().default(''),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  sourceId: integer('source_id').notNull().default(0),
  sonSourceId: integer('son_source_id').notNull().default(0), // 1奶补免费票等
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0), // 玩法主 id，如 limited_id
  sonId: bigint('son_id', { mode: 'number' }).notNull().default(0), // 子 id，如 limited_box_id
  num: integer('num').notNull().default(0),
  originalPrice: bigint('original_price', { mode: 'number' }).notNull().default(0), // 分
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 现金应付，分
  realPrice: bigint('real_price', { mode: 'number' }).notNull().default(0), // 实付口径，分
  integral: bigint('integral', { mode: 'number' }).notNull().default(0), // 平台币支付额，分
  boxCoin: bigint('box_coin', { mode: 'number' }).notNull().default(0), // 盲盒币支付额，分
  userCouponId: bigint('user_coupon_id', { mode: 'number' }).notNull().default(0),
  couponPrice: bigint('coupon_price', { mode: 'number' }).notNull().default(0), // 券抵扣，分
  snapDiscountsRate: numeric('snap_discounts_rate', { precision: 4, scale: 2, mode: 'number' }).notNull().default(0),
  payMode: smallint('pay_mode').notNull().default(0), // 1平台币 2现金 3盲盒币
  payChannel: varchar('pay_channel', { length: 16 }).notNull().default(''),
  tradeNo: varchar('trade_no', { length: 64 }).notNull().default(''), // 第三方交易号
  isPay: smallint('is_pay').notNull().default(0), // 1已支付
  isRefund: smallint('is_refund').notNull().default(0), // 1已退款
  payTime: timestamp('pay_time', { withTimezone: true }),
  customData: text('custom_data'), // DIY 等玩法存 wish/floors JSON
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [
  index('mh_order_uid_pay_idx').on(t.uid, t.isPay, t.payTime),
])

// 6 大玩法主表（字段对齐 tw_backend 对应 Model::getAll）
export const mhLimited = pgTable('mh_limited', {
  limitedId: bigint('limited_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_limited_id_seq'::regclass)`),
  categoryId: bigint('category_id', { mode: 'number' }).notNull().default(0),
  name: varchar('name', { length: 128 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  bigPic: varchar('big_pic', { length: 255 }).notNull().default(''),
  price: bigint('price', { mode: 'number' }).notNull().default(0), // 分
  vipLevel: integer('vip_level').notNull().default(0),
  discountsRate: numeric('discounts_rate', { precision: 4, scale: 2, mode: 'number' }).notNull().default(0),
  newUser: smallint('new_user').notNull().default(0),
  hotValue: integer('hot_value').notNull().default(0),
  tagText: varchar('tag_text', { length: 32 }).notNull().default(''),
  tagColor: varchar('tag_color', { length: 16 }).notNull().default(''),
  tagBgColor: varchar('tag_bg_color', { length: 16 }).notNull().default(''),
  channel: smallint('channel').notNull().default(63), // 可见平台位掩码，63 全部，与旧库 channel & ? > 0 一致
  num: integer('num').notNull().default(0), // 总箱数
  limitNum: integer('limit_num').notNull().default(0), // 限购，0不限
  totalCost: numeric('total_cost', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元，后台盈亏口径
  profit: numeric('profit', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元
  profitRate: numeric('profit_rate', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0),
  sales: integer('sales').notNull().default(0),
  recommend: smallint('recommend').notNull().default(0), // 1推荐到首页热门
  weigh: integer('weigh').notNull().default(0),
  isRelease: smallint('is_release').notNull().default(1),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }), // API 列表隐藏，与旧 LimitedModel::$hidden 一致
}, t => [index('mh_limited_list_idx').on(t.isRelease, t.status, t.categoryId, t.weigh)])

// 现库 mh_limited_box 无 status 列（旧 PHP 也不用 status 软删，删除为物理删除），已移除
// box_num 与旧 PHP 一致，表示箱子序号，用于“进行中箱子”的排序
export const mhLimitedBox = pgTable('mh_limited_box', {
  limitedBoxId: bigint('limited_box_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_limited_box_id_seq'::regclass)`),
  limitedId: bigint('limited_id', { mode: 'number' }).notNull(),
  boxNum: integer('box_num').notNull().default(0),
  isFinish: smallint('is_finish').notNull().default(0),
  firstData: text('first_data'), // JSON 首抽赏
  lastData: text('last_data'), // JSON 末抽赏
  globalData: text('global_data'), // JSON 全局赏
  pressureData: text('pressure_data'), // JSON 压箱赏
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_limited_box_lid_idx').on(t.limitedId, t.isFinish)])

// 现库无独立 association_id，复合业务键作 ORM 主键
export const mhLimitedAssociation = pgTable('mh_limited_association', {
  limitedId: bigint('limited_id', { mode: 'number' }).notNull(),
  limitedBoxId: bigint('limited_box_id', { mode: 'number' }).notNull(),
  limitedPrizeId: bigint('limited_prize_id', { mode: 'number' }).notNull().default(0),
  num: integer('num').notNull().default(0),
  stock: integer('stock').notNull().default(0),
}, t => [
  primaryKey({ columns: [t.limitedId, t.limitedBoxId, t.limitedPrizeId], name: 'mh_limited_association_pkey' }),
  index('mh_limited_assoc_idx').on(t.limitedId, t.limitedBoxId),
])

// 一番赏奖池模板
export const mhLimitedPrize = pgTable('mh_limited_prize', {
  limitedPrizeId: bigint('limited_prize_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_limited_prize_id_seq'::regclass)`),
  limitedId: bigint('limited_id', { mode: 'number' }).notNull(),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  level: integer('level').notNull().default(0),
  probability: integer('probability').notNull().default(0), // 千分位整数，展示时 /1000
  num: integer('num').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
}, t => [index('mh_limited_prize_lid_idx').on(t.limitedId)])

// 一番赏抽奖子单（现库无 prize_bag_id）
export const mhLimitedOrder = pgTable('mh_limited_order', {
  limitedOrderId: bigint('limited_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_limited_order_id_seq'::regclass)`),
  orderId: bigint('order_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  nickname: varchar('nickname', { length: 64 }).notNull().default(''),
  avatar: varchar('avatar', { length: 255 }).notNull().default(''),
  limitedId: bigint('limited_id', { mode: 'number' }).notNull().default(0),
  limitedBoxId: bigint('limited_box_id', { mode: 'number' }).notNull().default(0),
  limitedPrizeId: bigint('limited_prize_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  level: integer('level').notNull().default(0),
  specialType: smallint('special_type').notNull().default(0), // 特殊赏类型，普通抽为 0
  sortNum: bigint('sort_num', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
}, t => [index('mh_limited_order_box_idx').on(t.limitedBoxId, t.limitedOrderId)])

// 玩法等级配置；animation_url 在 mh_boutique_winning_lottery_animation
export const mhBoutique = pgTable('mh_boutique', {
  boutiqueId: bigint('boutique_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_boutique_id_seq'::regclass)`),
  levelCategoryKey: varchar('level_category_key', { length: 32 }).notNull().default(''),
  levelCategoryValue: varchar('level_category_value', { length: 64 }).notNull().default(''),
  levelKey: integer('level_key').notNull().default(0),
  levelName: varchar('level_name', { length: 64 }).notNull().default(''),
  levelIcon: varchar('level_icon', { length: 255 }).notNull().default(''),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_boutique_key_idx').on(t.levelCategoryKey, t.levelKey)])

// 等级开奖动画（按 boutique_id 关联，旧版随机取一条）
export const mhBoutiqueWinningLotteryAnimation = pgTable('mh_boutique_winning_lottery_animation', {
  boutiqueWinningLotteryAnimationId: bigint('boutique_winning_lottery_animation_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_boutique_winning_lottery_animation_id_seq'::regclass)`),
  boutiqueId: bigint('boutique_id', { mode: 'number' }).notNull().default(0),
  animationUrl: varchar('animation_url', { length: 255 }).notNull().default(''),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_boutique_anim_bid_idx').on(t.boutiqueId)])

export const mhKing = pgTable('mh_king', {
  kingId: bigint('king_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_king_id_seq'::regclass)`),
  categoryId: bigint('category_id', { mode: 'number' }).notNull().default(0),
  name: varchar('name', { length: 128 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  bigPic: varchar('big_pic', { length: 255 }).notNull().default(''),
  price: bigint('price', { mode: 'number' }).notNull().default(0),
  vipLevel: integer('vip_level').notNull().default(0),
  discountsRate: numeric('discounts_rate', { precision: 4, scale: 2, mode: 'number' }).notNull().default(0),
  commissionRate: numeric('commission_rate', { precision: 10, scale: 2, mode: 'number' }).notNull().default(0), // 魔王佣金比例%
  commissionExpire: integer('commission_expire').notNull().default(0), // 佣金有效抽数（旧 UI 弃用，仍入库）
  newUser: smallint('new_user').notNull().default(0),
  hotValue: integer('hot_value').notNull().default(0),
  singleCost: numeric('single_cost', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元，期望成本
  profit: numeric('profit', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元（已扣佣金）
  profitRate: numeric('profit_rate', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 百分数
  tagText: varchar('tag_text', { length: 32 }).notNull().default(''),
  tagColor: varchar('tag_color', { length: 16 }).notNull().default(''),
  tagBgColor: varchar('tag_bg_color', { length: 16 }).notNull().default(''),
  channel: integer('channel').notNull().default(31),
  recommend: smallint('recommend').notNull().default(0), // 1推荐到首页热门
  weigh: integer('weigh').notNull().default(0),
  isRelease: smallint('is_release').notNull().default(1),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_king_list_idx').on(t.isRelease, t.status, t.categoryId, t.weigh)])

export const mhBoundless = pgTable('mh_boundless', {
  boundlessId: bigint('boundless_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_boundless_id_seq'::regclass)`),
  categoryId: bigint('category_id', { mode: 'number' }).notNull().default(0),
  name: varchar('name', { length: 128 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  bigPic: varchar('big_pic', { length: 255 }).notNull().default(''),
  price: bigint('price', { mode: 'number' }).notNull().default(0),
  vipLevel: integer('vip_level').notNull().default(0),
  discountsRate: numeric('discounts_rate', { precision: 4, scale: 2, mode: 'number' }).notNull().default(0),
  newUser: smallint('new_user').notNull().default(0),
  hotValue: integer('hot_value').notNull().default(0),
  singleCost: numeric('single_cost', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元，单抽期望成本
  profit: numeric('profit', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元
  profitRate: numeric('profit_rate', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 百分数，保留 2 位小数
  tagText: varchar('tag_text', { length: 32 }).notNull().default(''),
  tagColor: varchar('tag_color', { length: 16 }).notNull().default(''),
  tagBgColor: varchar('tag_bg_color', { length: 16 }).notNull().default(''),
  channel: integer('channel').notNull().default(31),
  recommend: smallint('recommend').notNull().default(0), // 1推荐到首页热门
  weigh: integer('weigh').notNull().default(0),
  isRelease: smallint('is_release').notNull().default(1),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_boundless_list_idx').on(t.isRelease, t.status, t.categoryId, t.weigh)])

// 现库 mh_stages 无 big_pic、discounts_rate（旧版闯关赏也无），勿在 schema 里声明以免 select() 炸库
export const mhStages = pgTable('mh_stages', {
  stagesId: bigint('stages_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_stages_id_seq'::regclass)`),
  categoryId: bigint('category_id', { mode: 'number' }).notNull().default(0),
  name: varchar('name', { length: 128 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  price: bigint('price', { mode: 'number' }).notNull().default(0),
  vipLevel: integer('vip_level').notNull().default(0),
  newUser: smallint('new_user').notNull().default(0),
  hotValue: integer('hot_value').notNull().default(0),
  singleCost: numeric('single_cost', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元，期望成本
  profit: numeric('profit', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元
  profitRate: numeric('profit_rate', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 百分数
  tagText: varchar('tag_text', { length: 32 }).notNull().default(''),
  tagColor: varchar('tag_color', { length: 16 }).notNull().default(''),
  tagBgColor: varchar('tag_bg_color', { length: 16 }).notNull().default(''),
  channel: smallint('channel').notNull().default(63), // 可见平台位掩码，63 全部，与旧库 channel & ? > 0 一致
  recommend: smallint('recommend').notNull().default(0), // 1推荐到首页热门
  weigh: integer('weigh').notNull().default(0),
  isRelease: smallint('is_release').notNull().default(1),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_stages_list_idx').on(t.isRelease, t.status, t.categoryId, t.weigh)])

export const mhCasing = pgTable('mh_casing', {
  casingId: bigint('casing_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_casing_id_seq'::regclass)`),
  categoryId: bigint('category_id', { mode: 'number' }).notNull().default(0),
  name: varchar('name', { length: 128 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  bigPic: varchar('big_pic', { length: 255 }).notNull().default(''),
  price: bigint('price', { mode: 'number' }).notNull().default(0),
  vipLevel: integer('vip_level').notNull().default(0),
  discountsRate: numeric('discounts_rate', { precision: 4, scale: 2, mode: 'number' }).notNull().default(0),
  newUser: smallint('new_user').notNull().default(0),
  hotValue: integer('hot_value').notNull().default(0),
  singleCost: numeric('single_cost', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元，期望成本
  profit: numeric('profit', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元
  profitRate: numeric('profit_rate', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 百分数
  tagText: varchar('tag_text', { length: 32 }).notNull().default(''),
  tagColor: varchar('tag_color', { length: 16 }).notNull().default(''),
  tagBgColor: varchar('tag_bg_color', { length: 16 }).notNull().default(''),
  channel: smallint('channel').notNull().default(63), // 可见平台位掩码，63 全部，与旧库 channel & ? > 0 一致
  recommend: smallint('recommend').notNull().default(0), // 1推荐到首页热门
  weigh: integer('weigh').notNull().default(0),
  isRelease: smallint('is_release').notNull().default(1),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_casing_list_idx').on(t.isRelease, t.status, t.categoryId, t.weigh)])

// 钥匙赏主表（对齐旧 GoldenkeyModel；利润列若库缺见 sql/）
export const mhGoldenkey = pgTable('mh_goldenkey', {
  goldenkeyId: bigint('goldenkey_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_goldenkey_id_seq'::regclass)`),
  categoryId: bigint('category_id', { mode: 'number' }).notNull().default(0),
  name: varchar('name', { length: 128 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  bigPic: varchar('big_pic', { length: 255 }).notNull().default(''),
  price: bigint('price', { mode: 'number' }).notNull().default(0),
  vipLevel: integer('vip_level').notNull().default(0),
  discountsRate: numeric('discounts_rate', { precision: 4, scale: 2, mode: 'number' }).notNull().default(0),
  newUser: smallint('new_user').notNull().default(0),
  hotValue: integer('hot_value').notNull().default(0),
  singleCost: numeric('single_cost', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元，期望成本
  profit: numeric('profit', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元
  profitRate: numeric('profit_rate', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 百分数
  tagText: varchar('tag_text', { length: 32 }).notNull().default(''),
  tagColor: varchar('tag_color', { length: 16 }).notNull().default(''),
  tagBgColor: varchar('tag_bg_color', { length: 16 }).notNull().default(''),
  channel: integer('channel').notNull().default(31),
  recommend: smallint('recommend').notNull().default(0), // 1推荐到首页热门
  weigh: integer('weigh').notNull().default(0),
  isRelease: smallint('is_release').notNull().default(1),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_goldenkey_list_idx').on(t.isRelease, t.status, t.categoryId, t.weigh)])

export const mhTouch = pgTable('mh_touch', {
  touchId: bigint('touch_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_touch_id_seq'::regclass)`),
  categoryId: bigint('category_id', { mode: 'number' }).notNull().default(0),
  name: varchar('name', { length: 128 }).notNull().default(''),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  bigPic: varchar('big_pic', { length: 255 }).notNull().default(''),
  price: bigint('price', { mode: 'number' }).notNull().default(0),
  vipLevel: integer('vip_level').notNull().default(0),
  discountsRate: numeric('discounts_rate', { precision: 4, scale: 2, mode: 'number' }).notNull().default(0),
  newUser: smallint('new_user').notNull().default(0),
  hotValue: integer('hot_value').notNull().default(0),
  singleCost: numeric('single_cost', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元，期望成本
  profit: numeric('profit', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 元
  profitRate: numeric('profit_rate', { precision: 12, scale: 2, mode: 'number' }).notNull().default(0), // 百分数
  tagText: varchar('tag_text', { length: 32 }).notNull().default(''),
  tagColor: varchar('tag_color', { length: 16 }).notNull().default(''),
  tagBgColor: varchar('tag_bg_color', { length: 16 }).notNull().default(''),
  channel: integer('channel').notNull().default(31),
  recommend: smallint('recommend').notNull().default(0), // 1推荐到首页热门
  weigh: integer('weigh').notNull().default(0),
  isRelease: smallint('is_release').notNull().default(1),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_touch_list_idx').on(t.isRelease, t.status, t.categoryId, t.weigh)])

// 消息/广播表：is_all=true 为平台全员消息，否则只发给 to_uid；is_release=false 为下架
export const mhMessage = pgTable('mh_message', {
  messageId: bigint('message_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_message_message_id_seq'::regclass)`),
  title: varchar('title').notNull().default(''),
  content: text('content').notNull().default(''), // 富文本 HTML
  isRelease: smallint('is_release'), // 1上架 0下架，现库可为 NULL，查询按 1 过滤
  toUid: bigint('to_uid', { mode: 'number' }).notNull().default(0),
  isAll: smallint('is_all').notNull().default(0), // 1平台全员消息，0指定用户
  weigh: bigint('weigh', { mode: 'number' }).default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 消息已读记录：一条记录表示 uid 已读 message_id，无记录即未读
export const mhMessageUserLookRecord = pgTable('mh_message_user_look_record', {
  messageUserLookRecordId: bigint('message_user_look_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_message_user_look_record_message_user_look_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  messageId: bigint('message_id', { mode: 'number' }).notNull(),
  createTime: timestamp('create_time', { withTimezone: true }),
})
