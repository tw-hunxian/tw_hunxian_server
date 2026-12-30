import { sql } from 'drizzle-orm'
import { bigint, date, index, integer, numeric, pgTable, smallint, text, timestamp, varchar } from 'drizzle-orm/pg-core'

// 首页未迁移接口涉及的补充表定义；字段类型严格遵循 migration-field-types.mdc（tinyint -> smallint，datetime 可空无默认）

export const mhVisitorRecords = pgTable('mh_visitor_records', {
  // 物理列与线上一致：visitor_records_id（旧 MySQL / pgloader）
  visitorRecordId: bigint('visitor_records_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_visitor_records_visitor_records_id_seq'::regclass)`),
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
  usableMode: smallint('usable_mode').notNull().default(1), // 1禁用名单 2允许名单
  banBoundlessIds: text('ban_boundless_ids').notNull().default(''), // JSON 无限赏 id 列表；与 usable_mode 配合做禁用/允许
  banLimitedIds: text('ban_limited_ids').notNull().default(''), // JSON 一番赏 id 列表
  banCasingIds: text('ban_casing_ids').notNull().default(''), // JSON 盒中盒 id 列表；与 usable_mode 配合做禁用/允许
  banGoldenkeyIds: text('ban_goldenkey_ids').notNull().default(''), // JSON 金钥匙 id 列表
  banKingIds: text('ban_king_ids').notNull().default(''), // JSON 魔王赏 id 列表；与 usable_mode 配合做禁用/允许
  banStagesIds: text('ban_stages_ids').notNull().default(''), // JSON 闯关赏 id 列表；与 usable_mode 配合做禁用/允许
  banTouchIds: text('ban_touch_ids').notNull().default(''), // JSON 对对碰 id 列表；与 usable_mode 配合做禁用/允许
  weigh: integer('weigh').notNull().default(0), // 权重；后台列表 orderByDesc
  introduce: text('introduce').notNull().default(''), // 后台 desc 写入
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
  remark: varchar('remark', { length: 255 }).notNull().default(''),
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

// 分享优惠券主表（对齐 ShareCouponModel / mh_share_coupon）
export const mhShareCoupon = pgTable('mh_share_coupon', {
  shareCouponId: bigint('share_coupon_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_share_coupon_share_coupon_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0), // 用户ID
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 分享优惠券限额子表
export const mhShareCouponLimit = pgTable('mh_share_coupon_limit', {
  shareCouponLimitId: bigint('share_coupon_limit_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_share_coupon_limit_share_coupon_limit_id_seq'::regclass)`),
  shareCouponId: bigint('share_coupon_id', { mode: 'number' }).notNull().default(0),
  couponId: bigint('coupon_id', { mode: 'number' }).notNull().default(0),
  totalNum: integer('total_num').notNull().default(0), // 可分享总数
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 分享优惠券领取记录（列表汇总当日已发用）
export const mhShareCouponReceiveRecord = pgTable('mh_share_coupon_receive_record', {
  shareCouponReceiveRecordId: bigint('share_coupon_receive_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_share_coupon_receive_record_share_coupon_receive_record_id_seq'::regclass)`),
  shareCouponRecordId: bigint('share_coupon_record_id', { mode: 'number' }).notNull().default(0),
  sendUid: bigint('send_uid', { mode: 'number' }).notNull().default(0), // 发放用户
  receiveUid: bigint('receive_uid', { mode: 'number' }).notNull().default(0), // 领取用户
  couponId: bigint('coupon_id', { mode: 'number' }).notNull().default(0),
  num: integer('num').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhMonopoly = pgTable('mh_monopoly', {
  monopolyId: bigint('monopoly_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_monopoly_id_seq'::regclass)`),
  adminId: bigint('admin_id', { mode: 'number' }), // 创建/编辑管理员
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
  // 线上主键为 grid_id（旧 MySQL），不是 monopoly_grid_id
  gridId: bigint('grid_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_grid_grid_id_seq'::regclass)`),
  monopolyId: bigint('monopoly_id', { mode: 'number' }).notNull().default(0),
  gridNum: integer('grid_num').notNull().default(0),
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhMonopolyGridConfig = pgTable('mh_monopoly_grid_config', {
  // 线上主键为 m_config_id（旧 MySQL），不是 monopoly_grid_config_id
  mConfigId: bigint('m_config_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_grid_config_m_config_id_seq'::regclass)`),
  monopolyId: bigint('monopoly_id', { mode: 'number' }).notNull().default(0),
  gridNum: integer('grid_num').notNull().default(0),
  type: smallint('type').notNull().default(0), // 0无 1前进 2后退 3积分 4平台币 5商品 6优惠券 7抽奖次数 8无限赏 9盲盒币
  value: integer('value').notNull().default(0),
  num: integer('num').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 流水返利（奶补）规则；type=4 为流水补，与 MilkSubsidyModel::PRICE_MILK_SUBSIDY_TYPE 一致
export const mhMilkSubsidyRule = pgTable('mh_milk_subsidy_rule', {
  milkSubsidyRuleId: bigint('milk_subsidy_rule_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_milk_subsidy_rule_milk_subsidy_rule_id_seq'::regclass)`),
  type: smallint('type').notNull().default(0), // 1日补 2周补 3商城补 4流水补
  rewardType: smallint('reward_type').notNull().default(1), // 1百分比 2商品 3次数
  rate: numeric('rate', { precision: 10, scale: 2, mode: 'number' }).notNull().default(0), // 返利百分比展示值
  milkSubsidyLower: integer('milk_subsidy_lower').notNull().default(0), // 流水门槛，单位分
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 奶补规则奖励明细（对齐 MilkSubsidyRewardModel / mh_milk_subsidy_reward）
export const mhMilkSubsidyReward = pgTable('mh_milk_subsidy_reward', {
  milkSubsidyRewardId: bigint('milk_subsidy_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_milk_subsidy_reward_milk_subsidy_reward_id_seq'::regclass)`),
  milkSubsidyRuleId: bigint('milk_subsidy_rule_id', { mode: 'number' }).notNull().default(0),
  rewardValue: varchar('reward_value', { length: 60 }).notNull().default(''), // 按 reward_type：商品 id / 玩法主 id
  playType: smallint('play_type').notNull().default(0), // 1无限 2一番 5闯关 6箱子 7钥匙 8魔王 9对对碰
  num: integer('num').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 用户每日玩法支出；status=0 待补，流水返利条读当日待补汇总
export const mhUserDayPlayExpenditure = pgTable('mh_user_day_play_expenditure', {
  userDayPlayExpenditureId: bigint('user_day_play_expenditure_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_day_play_expenditure_user_day_play_expenditure_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  date: varchar('date', { length: 10 }).notNull().default(''), // YYYY-MM-DD
  price: integer('price').notNull().default(0), // 现金消费，分
  integral: integer('integral').notNull().default(0), // 平台币消费，分
  boxCoin: integer('box_coin').notNull().default(0), // 盲盒币消费，分
  gameCoin: integer('game_coin').notNull().default(0), // 游戏币；本接口总流水不含此项
  status: smallint('status').notNull().default(0), // 0待补 1已补 2未满足
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 奶补发放记录；C 端流水补历史 type=4
export const mhMilkSubsidyRecord = pgTable('mh_milk_subsidy_record', {
  milkSubsidyRecordId: bigint('milk_subsidy_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_milk_subsidy_record_milk_subsidy_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  adminId: bigint('admin_id', { mode: 'number' }).notNull().default(0),
  type: smallint('type').notNull().default(0), // 1日补 2周补 3商城补 4流水补
  coinType: smallint('coin_type').notNull().default(1), // 1平台币 2积分 3盲盒币
  rewardType: smallint('reward_type').notNull().default(1), // 1百分比 2商品 3次数
  rate: numeric('rate', { precision: 10, scale: 2, mode: 'number' }).notNull().default(0),
  totalProfit: bigint('total_profit', { mode: 'number' }).notNull().default(0), // 利润/流水基数，分
  totalPrice: bigint('total_price', { mode: 'number' }).notNull().default(0), // 总流水，分
  milkSubsidyIntegral: bigint('milk_subsidy_integral', { mode: 'number' }).notNull().default(0), // 发放金额，分
  startTime: date('start_time'),
  endTime: date('end_time'),
  actionTime: date('action_time'), // 业务日
  customData: text('custom_data'),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 平台币流水；source_id=2 购买一番赏抵扣
export const mhIntegralLog = pgTable('mh_integral_log', {
  integralLogId: bigint('integral_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_integral_log_integral_log_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  type: smallint('type').notNull().default(0), // 1加 2减
  before: bigint('before', { mode: 'number' }).notNull().default(0),
  num: bigint('num', { mode: 'number' }).notNull().default(0),
  after: bigint('after', { mode: 'number' }).notNull().default(0),
  introduce: varchar('introduce', { length: 255 }).notNull().default(''),
  adminId: bigint('admin_id', { mode: 'number' }).notNull().default(0), // 后台操作人
  remark: text('remark'), // 后台备注
  sourceId: integer('source_id').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 积分（B点）流水；source_id=7 购买一番积分奖励
export const mhPointsLog = pgTable('mh_points_log', {
  pointsLogId: bigint('points_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_points_log_points_log_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  type: smallint('type').notNull().default(0), // 1加 2减
  before: bigint('before', { mode: 'number' }).notNull().default(0),
  num: bigint('num', { mode: 'number' }).notNull().default(0),
  after: bigint('after', { mode: 'number' }).notNull().default(0),
  introduce: varchar('introduce', { length: 255 }).notNull().default(''),
  adminId: bigint('admin_id', { mode: 'number' }).notNull().default(0), // 后台操作人
  sourceId: integer('source_id').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 盲盒活动主表；box_type 1无限 5闯关；reward_type 1百分比 2平台币 3商品 4优惠券 5保底
export const mhBoxActivity = pgTable('mh_box_activity', {
  boxActivityId: bigint('box_activity_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_box_activity_box_activity_id_seq'::regclass)`),
  name: varchar('name', { length: 128 }).notNull().default(''),
  icon: varchar('icon', { length: 255 }).notNull().default(''),
  boxType: smallint('box_type').notNull().default(0), // 1无限 5闯关
  rewardType: smallint('reward_type').notNull().default(0), // 1百分比 2平台币 3商品 4优惠券 5保底
  rewardCoinType: smallint('reward_coin_type').notNull().default(0), // 1平台币 3盲盒币
  isRelease: smallint('is_release').notNull().default(0), // 0下架 1上架
  releaseTime: timestamp('release_time', { withTimezone: true }),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 盲盒活动绑定盒子；master_id = boundless_id / stages_id
export const mhBoxActivityBind = pgTable('mh_box_activity_bind', {
  boxActivityBindId: bigint('box_activity_bind_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_box_activity_bind_box_activity_bind_id_seq'::regclass)`),
  boxActivityId: bigint('box_activity_id', { mode: 'number' }).notNull().default(0),
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 盲盒活动奖励配置
export const mhBoxActivityReward = pgTable('mh_box_activity_reward', {
  boxActivityRewardId: bigint('box_activity_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_box_activity_reward_box_activity_reward_id_seq'::regclass)`),
  boxActivityId: bigint('box_activity_id', { mode: 'number' }).notNull().default(0),
  rewardCondition: integer('reward_condition').notNull().default(0), // 无限=赏品等级；闯关常=0
  // 线上库为 varchar（百分比/币面值/goods_id/coupon_id 字串）；join 商品/券时需 ::bigint
  rewardValue: varchar('reward_value', { length: 64 }).notNull().default(''),
  maxRewardNum: integer('max_reward_num').notNull().default(0), // 每日上限，0不限
  num: integer('num').notNull().default(1), // 优惠券数量
  coherentNum: integer('coherent_num').notNull().default(0), // 保底连续数
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 盲盒活动发放记录；reward_type 1百分比 2平台币 3商品 4优惠券 5保底
export const mhBoxActivityRecord = pgTable('mh_box_activity_record', {
  boxActivityRecordId: bigint('box_activity_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_box_activity_record_box_activity_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  orderId: bigint('order_id', { mode: 'number' }).notNull().default(0),
  sonOrderId: bigint('son_order_id', { mode: 'number' }).notNull().default(0),
  boxActivityId: bigint('box_activity_id', { mode: 'number' }).notNull().default(0),
  boxType: smallint('box_type').notNull().default(0), // 1无限 5闯关
  rewardType: smallint('reward_type').notNull().default(0), // 1百分比 2平台币 3商品 4优惠券 5保底
  rewardCoinType: smallint('reward_coin_type').notNull().default(1), // 1平台币 3盲盒币（reward_type=1,2）
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0), // boundless_id / stages_id
  rewardCondition: integer('reward_condition').notNull().default(0), // 触发条件（等级/关卡等）
  rewardValue: bigint('reward_value', { mode: 'number' }).notNull().default(0), // 分值或 goods_id/coupon_id
  num: integer('num').notNull().default(1), // 优惠券等数量
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 游戏币流水；source_id=2 赏袋分解
export const mhGameCoinLog = pgTable('mh_game_coin_log', {
  gameCoinLogId: bigint('game_coin_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_game_coin_log_game_coin_log_id_seq'::regclass)`),
  adminId: bigint('admin_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  type: smallint('type').notNull().default(0), // 1加 2减
  before: bigint('before', { mode: 'number' }).notNull().default(0),
  num: bigint('num', { mode: 'number' }).notNull().default(0),
  after: bigint('after', { mode: 'number' }).notNull().default(0),
  introduce: varchar('introduce', { length: 255 }).notNull().default(''),
  remark: text('remark'),
  sourceId: smallint('source_id').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 盲盒币流水；source_id=7 购买一番赏
export const mhBoxCoinLog = pgTable('mh_box_coin_log', {
  boxCoinLogId: bigint('box_coin_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_box_coin_log_box_coin_log_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  type: smallint('type').notNull().default(0), // 1加 2减
  before: bigint('before', { mode: 'number' }).notNull().default(0),
  num: bigint('num', { mode: 'number' }).notNull().default(0),
  after: bigint('after', { mode: 'number' }).notNull().default(0),
  introduce: varchar('introduce', { length: 255 }).notNull().default(''),
  adminId: bigint('admin_id', { mode: 'number' }).notNull().default(0), // 后台操作人
  remark: text('remark'), // 后台备注
  sourceId: integer('source_id').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 用户间平台币赠送记录
export const mhIntegralGive = pgTable('mh_integral_give', {
  integralGiveId: bigint('integral_give_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_integral_give_id_seq'::regclass)`),
  senderId: bigint('sender_id', { mode: 'number' }).notNull().default(0),
  recipientId: bigint('recipient_id', { mode: 'number' }).notNull().default(0),
  num: bigint('num', { mode: 'number' }).notNull().default(0), // 分
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 免费抽奖次数
export const mhUserLotteryNum = pgTable('mh_user_lottery_num', {
  userLotteryNumId: bigint('user_lottery_num_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_lottery_num_user_lottery_num_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  playType: smallint('play_type').notNull().default(0), // 2一番
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0),
  num: integer('num').notNull().default(0),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhUserLotteryNumRecords = pgTable('mh_user_lottery_num_records', {
  userLotteryNumRecordsId: bigint('user_lottery_num_records_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_lottery_num_records_user_lottery_num_records_id_seq'::regclass)`),
  userLotteryNumId: bigint('user_lottery_num_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  playType: smallint('play_type').notNull().default(0),
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0),
  sourceId: integer('source_id').notNull().default(0),
  type: smallint('type').notNull().default(0), // 1加 2减
  num: integer('num').notNull().default(0),
  remark: varchar('remark', { length: 255 }).notNull().default(''),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 日盈亏；setUserProfit 写入
export const mhUserProfitStatistics = pgTable('mh_user_profit_statistics', {
  userProfitStatisticsId: bigint('user_profit_statistics_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_profit_statistics_user_profit_statistics_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  date: varchar('date', { length: 10 }).notNull().default(''),
  dayProfit: bigint('day_profit', { mode: 'number' }).notNull().default(0),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhUserExtend = pgTable('mh_user_extend', {
  uid: bigint('uid', { mode: 'number' }).primaryKey(),
  totalProfit: bigint('total_profit', { mode: 'number' }).notNull().default(0),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhUserStatistics = pgTable('mh_user_statistics', {
  userStatisticsId: bigint('user_statistics_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_statistics_user_statistics_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  date: varchar('date', { length: 10 }).notNull().default(''),
  boxType: integer('box_type').notNull().default(0), // source_id
  orderNum: integer('order_num').notNull().default(0),
  buyNum: integer('buy_num').notNull().default(0),
  amount: bigint('amount', { mode: 'number' }).notNull().default(0),
  integral: bigint('integral', { mode: 'number' }).notNull().default(0),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhUserStatisticsLevel = pgTable('mh_user_statistics_level', {
  userStatisticsLevelId: bigint('user_statistics_level_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_statistics_level_user_statistics_level_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  date: varchar('date', { length: 10 }).notNull().default(''),
  boxType: integer('box_type').notNull().default(0),
  level: integer('level').notNull().default(0),
  buyNum: integer('buy_num').notNull().default(0),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhExhibition = pgTable('mh_exhibition', {
  exhibitionId: bigint('exhibition_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_exhibition_exhibition_id_seq'::regclass)`),
  name: varchar('name', { length: 60 }).notNull().default(''),
  weigh: integer('weigh').notNull().default(0),
  startDate: timestamp('start_date', { withTimezone: true }),
  endDate: timestamp('end_date', { withTimezone: true }),
  img: varchar('img', { length: 255 }).notNull().default(''),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhExhibitionGoods = pgTable('mh_exhibition_goods', {
  exhibitionGoodsId: bigint('exhibition_goods_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_exhibition_goods_exhibition_goods_id_seq'::regclass)`),
  exhibitionId: bigint('exhibition_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 展馆奖励；reward_type 1商品 2优惠券 3平台币 4积分 5盲盒币
export const mhExhibitionReward = pgTable('mh_exhibition_reward', {
  exhibitionRewardId: bigint('exhibition_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_exhibition_reward_exhibition_reward_id_seq'::regclass)`),
  exhibitionId: bigint('exhibition_id', { mode: 'number' }).notNull().default(0),
  rewardType: smallint('reward_type').notNull().default(0),
  rewardValue: integer('reward_value').notNull().default(0),
  num: integer('num').notNull().default(1),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhUserExhibitionRewardReceiveRecords = pgTable('mh_user_exhibition_reward_receive_records', {
  userExhibitionRewardId: bigint('user_exhibition_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_exhibition_reward_receive_records_user_exhibition_reward_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  exhibitionId: bigint('exhibition_id', { mode: 'number' }).notNull().default(0),
  rewardType: smallint('reward_type').notNull().default(0),
  rewardValue: integer('reward_value').notNull().default(0),
  num: integer('num').notNull().default(1),
  customData: text('custom_data'),
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhUserExhibitionLightupRecords = pgTable('mh_user_exhibition_lightup_records', {
  userExhibitionRecordsId: bigint('user_exhibition_records_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_exhibition_lightup_records_user_exhibition_records_id_seq'::regclass)`),
  exhibitionId: bigint('exhibition_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  preLightup: smallint('pre_lightup').notNull().default(0), // 0已点亮 1预点亮
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 用户心愿展馆记录；play_type 1无限 2一番 5闯关；status 0进行中 1已完成
export const mhUserWishExhibitionRecords = pgTable('mh_user_wish_exhibition_records', {
  userWishExhibitionRecordsId: bigint('user_wish_exhibition_records_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_wish_exhibition_records_user_wish_exhibition_records_id_seq'::regclass)`),
  wishExhibitionId: bigint('wish_exhibition_id', { mode: 'number' }).notNull().default(0),
  wishExhibitionBindId: bigint('wish_exhibition_bind_id', { mode: 'number' }).notNull().default(0),
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0),
  playType: smallint('play_type').notNull().default(1),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhUserWishExhibitionSelectGoodsRecords = pgTable('mh_user_wish_exhibition_select_goods_records', {
  userSelectGoodsRecordsId: bigint('user_select_goods_records_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_wish_exhibition_select_goods_records_user_select_goods_records_id_seq'::regclass)`),
  userWishExhibitionRecordsId: bigint('user_wish_exhibition_records_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  level: smallint('level').notNull().default(0),
  status: smallint('status').notNull().default(2), // 0已点亮 1预点亮 2待点亮
  createTime: timestamp('create_time', { withTimezone: true }), // 旧 getNotLightupNum/getLightupGoodsIds 按当日过滤
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhWishExhibition = pgTable('mh_wish_exhibition', {
  wishExhibitionId: bigint('wish_exhibition_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_wish_exhibition_wish_exhibition_id_seq'::regclass)`),
  name: varchar('name', { length: 60 }).notNull().default(''),
  weigh: integer('weigh').notNull().default(0),
  startDate: timestamp('start_date', { withTimezone: true }),
  endDate: timestamp('end_date', { withTimezone: true }),
  everyDayCreateNum: integer('every_day_create_num').notNull().default(0), // 每日创建次数
  goodsNum: integer('goods_num').notNull().default(0), // 选择商品个数
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhWishExhibitionBind = pgTable('mh_wish_exhibition_bind', {
  wishExhibitionBindId: bigint('wish_exhibition_bind_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_wish_exhibition_bind_wish_exhibition_bind_id_seq'::regclass)`),
  wishExhibitionId: bigint('wish_exhibition_id', { mode: 'number' }).notNull().default(0),
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0), // 盒子主键
  playType: smallint('play_type').notNull().default(1), // 1无限 2一番 5闯关
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhWishExhibitionSelectBoxLevel = pgTable('mh_wish_exhibition_select_box_level', {
  wishExhibitionSelectBoxLevelId: bigint('wish_exhibition_select_box_level_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_wish_exhibition_select_box_level_wish_exhibition_select_box_level_id_seq'::regclass)`),
  wishExhibitionId: bigint('wish_exhibition_id', { mode: 'number' }).notNull().default(0),
  wishExhibitionBindId: bigint('wish_exhibition_bind_id', { mode: 'number' }).notNull().default(0),
  level: smallint('level').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// reward_type 1商品 2优惠券 3平台币 4积分 5盲盒币 6百分比；MySQL reward_value 为 varchar，业务按数字读写
export const mhWishExhibitionReward = pgTable('mh_wish_exhibition_reward', {
  wishExhibitionRewardId: bigint('wish_exhibition_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_wish_exhibition_reward_wish_exhibition_reward_id_seq'::regclass)`),
  wishExhibitionId: bigint('wish_exhibition_id', { mode: 'number' }).notNull().default(0),
  rewardType: smallint('reward_type').notNull().default(0),
  rewardCoinType: smallint('reward_coin_type').notNull().default(0), // 1平台币 2积分 3盲盒币
  rewardValue: varchar('reward_value', { length: 60 }).notNull().default(''),
  num: integer('num').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 主键列名对齐旧 MySQL user_wish_exhibition_reward_id
export const mhUserWishExhibitionRewardReceiveRecords = pgTable('mh_user_wish_exhibition_reward_receive_records', {
  userWishExhibitionRewardId: bigint('user_wish_exhibition_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_wish_exhibition_reward_receive_records_user_wish_exhibition_reward_id_seq'::regclass)`),
  wishExhibitionId: bigint('wish_exhibition_id', { mode: 'number' }).notNull().default(0),
  wishExhibitionBindId: bigint('wish_exhibition_bind_id', { mode: 'number' }).notNull().default(0),
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  rewardType: smallint('reward_type').notNull().default(0),
  rewardCoinType: smallint('reward_coin_type').notNull().default(0),
  rewardValue: varchar('reward_value', { length: 60 }).notNull().default(''),
  num: integer('num').notNull().default(0),
  customData: text('custom_data'),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 赛季主表；is_open_season=1 时 saveUserDayExpenditure 写用户赛季流水
export const mhSeason = pgTable('mh_season', {
  seasonId: bigint('season_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_season_season_id_seq'::regclass)`),
  title: varchar('title', { length: 128 }).notNull().default(''),
  startTime: timestamp('start_time', { withTimezone: true }),
  endTime: timestamp('end_time', { withTimezone: true }),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhSeasonUserExpenditure = pgTable('mh_season_user_expenditure', {
  seasonUserExpenditureId: bigint('season_user_expenditure_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_season_user_expenditure_season_user_expenditure_id_seq'::regclass)`),
  seasonId: bigint('season_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  totalPrice: bigint('total_price', { mode: 'number' }).notNull().default(0), // 赛季累计实付，分
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 迁移接口非业务异常落库，便于对照终端 400 / console.error
export const mhApiErrorLog = pgTable('mh_api_error_log', {
  errorLogId: bigint('error_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_api_error_log_error_log_id_seq'::regclass)`),
  route: varchar('route', { length: 191 }).notNull().default(''), // 如 /api/client/limited/submit
  message: text('message').notNull().default(''),
  stack: text('stack').notNull().default(''),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0), // 未登录为 0
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 无限赏奖池（无 is_king）
export const mhBoundlessPrize = pgTable('mh_boundless_prize', {
  boundlessPrizeId: bigint('boundless_prize_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_boundless_prize_id_seq'::regclass)`),
  boundlessId: bigint('boundless_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  level: integer('level').notNull().default(0),
  probability: integer('probability').notNull().default(0), // 千分位整数
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_boundless_prize_bid_idx').on(t.boundlessId)])

// 钥匙赏奖池
export const mhGoldenkeyPrize = pgTable('mh_goldenkey_prize', {
  goldenkeyPrizeId: bigint('goldenkey_prize_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_goldenkey_prize_id_seq'::regclass)`),
  goldenkeyId: bigint('goldenkey_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  level: integer('level').notNull().default(0),
  probability: integer('probability').notNull().default(0), // 千分位整数
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_goldenkey_prize_gid_idx').on(t.goldenkeyId)])

// 钥匙赏等级概率/升级浮动（goldenkey_list）
export const mhGoldenkeyProbability = pgTable('mh_goldenkey_probability', {
  goldenkeyProbabilityId: bigint('goldenkey_probability_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_goldenkey_probability_id_seq'::regclass)`),
  goldenkeyId: bigint('goldenkey_id', { mode: 'number' }).notNull().default(0),
  level: integer('level').notNull().default(0),
  probability: integer('probability').notNull().default(0), // 获得钥匙概率，千分位
  isOpenUpgrade: smallint('is_open_upgrade').notNull().default(0), // 1开启升级
  upperLimitFloat: integer('upper_limit_float').notNull().default(0), // 上浮 %
  lowerLimitFloat: integer('lower_limit_float').notNull().default(0), // 下浮 %
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_goldenkey_probability_gid_idx').on(t.goldenkeyId)])

// 钥匙赏抽奖子单
export const mhGoldenkeyOrder = pgTable('mh_goldenkey_order', {
  goldenkeyOrderId: bigint('goldenkey_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_goldenkey_order_id_seq'::regclass)`),
  orderId: bigint('order_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  nickname: varchar('nickname', { length: 64 }).notNull().default(''),
  avatar: varchar('avatar', { length: 255 }).notNull().default(''),
  goldenkeyId: bigint('goldenkey_id', { mode: 'number' }).notNull().default(0),
  goldenkeyPrizeId: bigint('goldenkey_prize_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  prizeBagId: bigint('prize_bag_id', { mode: 'number' }).notNull().default(0),
  isGoldenkey: smallint('is_goldenkey').notNull().default(0), // 1抽到钥匙
  sortNum: bigint('sort_num', { mode: 'number' }).notNull().default(0),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_goldenkey_order_gid_idx').on(t.goldenkeyId, t.goldenkeyOrderId)])

// 钥匙赏升级记录
export const mhGoldenkeyRecord = pgTable('mh_goldenkey_record', {
  goldenkeyRecordId: bigint('goldenkey_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_goldenkey_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  getGoldenkeyOrderId: bigint('get_goldenkey_order_id', { mode: 'number' }).notNull().default(0),
  getGoldenkeyId: bigint('get_goldenkey_id', { mode: 'number' }).notNull().default(0),
  getGoldenkeyTime: timestamp('get_goldenkey_time', { withTimezone: true }),
  getPrizeBagId: bigint('get_prize_bag_id', { mode: 'number' }).notNull().default(0),
  upgradeGoldenkeyOrderId: bigint('upgrade_goldenkey_order_id', { mode: 'number' }).notNull().default(0),
  upgradeGoldenkeyId: bigint('upgrade_goldenkey_id', { mode: 'number' }).notNull().default(0),
  upgradeGoldenkeyPrizeId: bigint('upgrade_goldenkey_prize_id', { mode: 'number' }).notNull().default(0),
  upgradeGoodsId: bigint('upgrade_goods_id', { mode: 'number' }).notNull().default(0),
  upgradePrizeBagId: bigint('upgrade_prize_bag_id', { mode: 'number' }).notNull().default(0),
  convertPrizeId: bigint('convert_prize_id', { mode: 'number' }).notNull().default(0),
  convertGoodsId: bigint('convert_goods_id', { mode: 'number' }).notNull().default(0),
  convertGoldenkeyOrderId: bigint('convert_goldenkey_order_id', { mode: 'number' }).notNull().default(0),
  convertPrizeBagId: bigint('convert_prize_bag_id', { mode: 'number' }).notNull().default(0),
  isUpgrade: smallint('is_upgrade').notNull().default(0), // 1已升级
  upgradeTime: timestamp('upgrade_time', { withTimezone: true }),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 无限赏抽奖子单
export const mhBoundlessOrder = pgTable('mh_boundless_order', {
  boundlessOrderId: bigint('boundless_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_boundless_order_id_seq'::regclass)`),
  orderId: bigint('order_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  nickname: varchar('nickname', { length: 64 }).notNull().default(''),
  avatar: varchar('avatar', { length: 255 }).notNull().default(''),
  boundlessId: bigint('boundless_id', { mode: 'number' }).notNull().default(0),
  boundlessPrizeId: bigint('boundless_prize_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  sortNum: bigint('sort_num', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }), // 现库无 update_time
}, t => [index('mh_boundless_order_bid_idx').on(t.boundlessId, t.boundlessOrderId)])

// 魔王赏奖池；is_king=1 为登基赏品
export const mhKingPrize = pgTable('mh_king_prize', {
  kingPrizeId: bigint('king_prize_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_king_prize_id_seq'::regclass)`),
  kingId: bigint('king_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  level: integer('level').notNull().default(0),
  probability: integer('probability').notNull().default(0), // 千分位整数
  isKing: smallint('is_king').notNull().default(0), // 1=魔王赏
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_king_prize_kid_idx').on(t.kingId)])

// 魔王赏抽奖子单
export const mhKingOrder = pgTable('mh_king_order', {
  kingOrderId: bigint('king_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_king_order_id_seq'::regclass)`),
  orderId: bigint('order_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  nickname: varchar('nickname', { length: 64 }).notNull().default(''),
  avatar: varchar('avatar', { length: 255 }).notNull().default(''),
  kingId: bigint('king_id', { mode: 'number' }).notNull().default(0),
  kingPrizeId: bigint('king_prize_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  sortNum: bigint('sort_num', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }), // 现库无 update_time
}, t => [index('mh_king_order_kid_idx').on(t.kingId, t.kingOrderId)])

// 登基成为魔王的记录
export const mhKingRecord = pgTable('mh_king_record', {
  kingRecordId: bigint('king_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_king_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  orderId: bigint('order_id', { mode: 'number' }).notNull().default(0),
  kingId: bigint('king_id', { mode: 'number' }).notNull().default(0),
  kingPrizeId: bigint('king_prize_id', { mode: 'number' }).notNull().default(0),
  level: integer('level').notNull().default(0),
  sortNum: bigint('sort_num', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
}, t => [index('mh_king_record_kid_idx').on(t.kingId, t.kingRecordId)])

// 魔王分佣流水
export const mhKingCommission = pgTable('mh_king_commission', {
  kingCommissionId: bigint('king_commission_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_king_commission_id_seq'::regclass)`),
  receiveUid: bigint('receive_uid', { mode: 'number' }).notNull().default(0),
  sourceUid: bigint('source_uid', { mode: 'number' }).notNull().default(0),
  sourceOrderId: bigint('source_order_id', { mode: 'number' }).notNull().default(0),
  kingRecordId: bigint('king_record_id', { mode: 'number' }).notNull().default(0),
  kingId: bigint('king_id', { mode: 'number' }).notNull().default(0),
  integral: bigint('integral', { mode: 'number' }).notNull().default(0), // 分
  num: integer('num').notNull().default(0),
  isReceive: smallint('is_receive').notNull().default(0), // 0未领 1已领
  createTime: timestamp('create_time', { withTimezone: true }),
}, t => [index('mh_king_commission_kid_idx').on(t.kingId, t.receiveUid)])

// 头衔定义（抽赏纪录 badge_pic / 我的勛章列表）
export const mhUserBadge = pgTable('mh_user_badge', {
  badgeId: bigint('badge_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_badge_badge_id_seq'::regclass)`),
  title: varchar('title', { length: 255 }).notNull().default('0'),
  attrType: smallint('attr_type').notNull().default(0), // 1现金消费 2平台流水 3玩法流水 4出奖价值 5其他
  attrSonType: smallint('attr_son_type').notNull().default(0), // 0全部 1无限…8魔王 9对对碰
  attrValue: integer('attr_value').notNull().default(0), // 目标金额（分）
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  status: smallint('status').default(0), // 0正常 1删除
  weigh: integer('weigh').notNull().default(0),
  startTime: date('start_time'), // 活动开始
  endTime: date('end_time'), // 活动结束
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 用户头衔领取 / 佩戴
export const mhUserBadgeReceive = pgTable('mh_user_badge_receive', {
  receiveBadgeId: bigint('receive_badge_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_badge_receive_receive_badge_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }),
  badgeId: bigint('badge_id', { mode: 'number' }).notNull().default(0),
  status: smallint('status').default(0), // 0正常 1删除
  isTop: smallint('is_top').notNull().default(0), // 1佩戴中，对齐 BaseModel::IS_RELEASE_SHOW
  adminId: bigint('admin_id', { mode: 'number' }).notNull().default(0), // 后台赠送管理员
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_user_badge_receive_uid_badge_idx').on(t.uid, t.badgeId)])

// 头衔进度：用户按日消费统计
export const mhUserBadgePrice = pgTable('mh_user_badge_price', {
  badgePriceId: bigint('badge_price_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_badge_price_badge_price_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  date: date('date'),
  attrType: smallint('attr_type'), // 玩法类型 1无限…9对对碰
  cashPrice: integer('cash_price').notNull().default(0), // 分
  integral: integer('integral').notNull().default(0), // 分
  boxCoin: integer('box_coin').notNull().default(0), // 分
  drawPrice: integer('draw_price').notNull().default(0), // 分
}, t => [index('mh_user_badge_price_uid_date_type_idx').on(t.uid, t.date, t.attrType)])

// VIP 等级规则（勛章 Tab / 升級有禮）
export const mhVipRule = pgTable('mh_vip_rule', {
  vipLevelId: bigint('vip_level_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_vip_rule_vip_level_id_seq'::regclass)`),
  vipLevel: integer('vip_level').notNull().default(0),
  icon: varchar('icon', { length: 255 }).notNull().default(''),
  consumeLower: integer('consume_lower').notNull().default(0), // 升级所需积分（分）
  diyMaxConsume: bigint('diy_max_consume', { mode: 'number' }).notNull().default(0), // DIY 可选心仪成本上限（分）；0=不限
  dayLimitMoney: integer('day_limit_money').notNull().default(0), // 每日赠送额度（分）
  dayPointsExchangeNum: integer('day_points_exchange_num').notNull().default(0), // 每日积分商城可兑换次数，0不限
  status: smallint('status').default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// VIP 等级升级奖励；reward_type 0积分 1商品 2优惠券
export const mhVipLevelReward = pgTable('mh_vip_level_reward', {
  vipLevelRewardId: bigint('vip_level_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_vip_level_reward_vip_level_reward_id_seq'::regclass)`),
  vipLevel: integer('vip_level').notNull().default(0),
  rewardType: smallint('reward_type').notNull().default(0), // 0积分 1商品 2优惠券
  rewardValue: integer('reward_value').notNull().default(0), // 积分分 / goods_id / coupon_id
  num: integer('num').notNull().default(1),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// VIP 积分商城商品
export const mhPointsMall = pgTable('mh_points_mall', {
  pointsMallId: bigint('points_mall_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_points_mall_points_mall_id_seq'::regclass)`),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0), // 商品 id 或优惠券 id
  stock: integer('stock').notNull().default(0),
  vipLevel: integer('vip_level').notNull().default(0), // 可购买等级
  shelfStatus: smallint('shelf_status').notNull().default(0), // 0下架 1上架
  status: smallint('status').notNull().default(0), // 0正常 1删除
  weigh: integer('weigh').notNull().default(0),
  price: integer('price').notNull().default(0), // 分；优惠券售价
  coverPic: varchar('cover_pic', { length: 255 }).notNull().default(''),
  bigPic: varchar('big_pic', { length: 255 }).notNull().default(''),
  type: smallint('type').notNull().default(0), // 0商品 1优惠券
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 积分商城订单
export const mhPointsMallOrder = pgTable('mh_points_mall_order', {
  pointsMallOrderId: bigint('points_mall_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_points_mall_order_points_mall_order_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  orderNo: varchar('order_no', { length: 60 }).notNull().default(''),
  mallPointsId: bigint('mall_points_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  type: smallint('type').notNull().default(0), // 0商品 1优惠券
  isPay: smallint('is_pay').notNull().default(0), // 1已支付
  points: integer('points').notNull().default(0), // 支付积分，分
  num: integer('num').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 闯关赏关卡
export const mhStagesBarrier = pgTable('mh_stages_barrier', {
  stagesBarrierId: bigint('stages_barrier_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_stages_barrier_id_seq'::regclass)`),
  stagesId: bigint('stages_id', { mode: 'number' }).notNull().default(0),
  barrierNum: integer('barrier_num').notNull().default(0), // 关卡序号，从 1 起
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_stages_barrier_sid_idx').on(t.stagesId, t.barrierNum)])

// 闯关赏关卡奖池；is_pass=1 为通关赏（发下一关票）
export const mhStagesBarrierPrize = pgTable('mh_stages_barrier_prize', {
  stagesBarrierPrizeId: bigint('stages_barrier_prize_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_stages_barrier_prize_id_seq'::regclass)`),
  stagesId: bigint('stages_id', { mode: 'number' }).notNull().default(0),
  stagesBarrierId: bigint('stages_barrier_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  level: integer('level').notNull().default(0),
  probability: integer('probability').notNull().default(0), // 千分位整数
  isPass: smallint('is_pass').notNull().default(0), // 1通关赏
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_stages_barrier_prize_bid_idx').on(t.stagesBarrierId)])

// 闯关赏抽奖子单
export const mhStagesOrder = pgTable('mh_stages_order', {
  stagesOrderId: bigint('stages_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_stages_order_id_seq'::regclass)`),
  orderId: bigint('order_id', { mode: 'number' }).notNull().default(0),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  nickname: varchar('nickname', { length: 64 }).notNull().default(''),
  avatar: varchar('avatar', { length: 255 }).notNull().default(''),
  stagesId: bigint('stages_id', { mode: 'number' }).notNull().default(0),
  stagesBarrierId: bigint('stages_barrier_id', { mode: 'number' }).notNull().default(0),
  stagesBarrierPrizeId: bigint('stages_barrier_prize_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  isPass: smallint('is_pass').notNull().default(0), // 是否抽中通关赏
  sortNum: bigint('sort_num', { mode: 'number' }).notNull().default(0), // 关卡内发号
  stagesTotalSortNum: bigint('stages_total_sort_num', { mode: 'number' }).notNull().default(0), // 套维度跨关总发号
  createTime: timestamp('create_time', { withTimezone: true }),
}, t => [
  index('mh_stages_order_bid_idx').on(t.stagesBarrierId, t.stagesOrderId),
  index('mh_stages_order_total_idx').on(t.stagesId, t.stagesTotalSortNum),
])

// 用户关卡通关票库存
export const mhStagesBarrierTickets = pgTable('mh_stages_barrier_tickets', {
  stagesBarrierTicketsId: bigint('stages_barrier_tickets_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_stages_barrier_tickets_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  stagesId: bigint('stages_id', { mode: 'number' }).notNull().default(0),
  stagesBarrierId: bigint('stages_barrier_id', { mode: 'number' }).notNull().default(0),
  ticket: integer('ticket').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_stages_barrier_tickets_uid_idx').on(t.uid, t.stagesId, t.stagesBarrierId)])

// 通关票加减流水
export const mhStagesTicketLog = pgTable('mh_stages_ticket_log', {
  stagesTicketLogId: bigint('stages_ticket_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_stages_ticket_log_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  before: integer('before').notNull().default(0),
  num: integer('num').notNull().default(0),
  after: integer('after').notNull().default(0),
  type: smallint('type').notNull().default(0), // 1加 2减
  stagesId: bigint('stages_id', { mode: 'number' }).notNull().default(0),
  stagesBarrierId: bigint('stages_barrier_id', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 闯关赏排行榜活动（master_id = mh_stages.stages_id）
export const mhRanking = pgTable('mh_ranking', {
  rankingId: bigint('ranking_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_ranking_id_seq'::regclass)`),
  title: varchar('title', { length: 60 }).notNull().default(''),
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0), // 盒子ID（闯关赏 stages_id）
  rewardType: smallint('reward_type').notNull().default(0), // 2货币 3商品 4优惠券
  rewardCoinType: smallint('reward_coin_type').default(1), // 1平台币 3盲盒币
  rewardValue: varchar('reward_value', { length: 20 }).notNull().default(''), // 货币为分；商品/券为对应 id
  num: smallint('num').default(1), // 商品/优惠券数量
  startTime: timestamp('start_time', { withTimezone: true }),
  endTime: timestamp('end_time', { withTimezone: true }),
  isOpen: smallint('is_open').default(0), // 是否已发放奖励 1是 0否
  isRelease: smallint('is_release').default(0), // 0下架 1上架
  status: smallint('status').default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 排行榜奖励领取记录（对齐 25-12-04_ranking.sql）
export const mhRankingRewardRecord = pgTable('mh_ranking_reward_record', {
  rankingRewardRecordId: bigint('ranking_reward_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_ranking_reward_record_ranking_reward_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  rankingId: bigint('ranking_id', { mode: 'number' }).notNull().default(0),
  customData: text('custom_data'),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 闯关通关记录（打最终关时写入；排行榜按 uid 聚合）
export const mhStagesFinishRecord = pgTable('mh_stages_finish_record', {
  stagesFinishRecordId: bigint('stages_finish_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_stages_finish_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  stagesId: bigint('stages_id', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
}, t => [index('mh_stages_finish_record_sid_time_idx').on(t.stagesId, t.createTime)])

// VIP 每日奖励；reward_type 0积分 2优惠券
export const mhVipDailyReward = pgTable('mh_vip_daily_reward', {
  vipDailyRewardId: bigint('vip_daily_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_vip_daily_reward_vip_daily_reward_id_seq'::regclass)`),
  vipLevel: integer('vip_level').notNull().default(0),
  rewardType: smallint('reward_type').notNull().default(0), // 0积分 2优惠券
  rewardValue: integer('reward_value').notNull().default(0), // 积分分 / 券 id
  num: integer('num').notNull().default(1),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 任务；task_category 1基础 2富游；task_type 1每日 2每周
export const mhTask = pgTable('mh_task', {
  taskId: bigint('task_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_task_task_id_seq'::regclass)`),
  name: varchar('name', { length: 255 }).notNull().default(''),
  icon: varchar('icon', { length: 255 }).notNull().default(''),
  taskCategory: smallint('task_category').notNull().default(1), // 1基础 2富游
  taskType: smallint('task_type').notNull().default(1), // 1每日 2每周
  conditionType: smallint('condition_type').notNull().default(0), // 0现金 1次数 2等级次数 3平台币
  conditionValue: integer('condition_value').notNull().default(0),
  boxType: smallint('box_type').notNull().default(0), // 0全部 1无限…
  boxLevel: integer('box_level').notNull().default(0), // 0全部
  introduce: varchar('introduce', { length: 255 }),
  expandId: bigint('expand_id', { mode: 'number' }).notNull().default(0), // 富游 monopoly_id
  startDate: date('start_date'),
  endDate: date('end_date'),
  isRelease: smallint('is_release').notNull().default(0), // 0下架 1上架
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhTaskReward = pgTable('mh_task_reward', {
  taskRewardId: bigint('task_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_task_reward_task_reward_id_seq'::regclass)`),
  taskId: bigint('task_id', { mode: 'number' }).notNull().default(0),
  rewardType: smallint('reward_type').notNull().default(0), // 0积分 1商品 2券 3平台币 4步数
  rewardValue: integer('reward_value').notNull().default(0),
  num: integer('num').notNull().default(1),
  status: smallint('status').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhTaskRewardReceiveLog = pgTable('mh_task_reward_receive_log', {
  taskReceiveLogId: bigint('task_receive_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_task_reward_receive_log_task_receive_log_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  taskId: bigint('task_id', { mode: 'number' }).notNull().default(0),
  sourceId: smallint('source_id').notNull().default(0), // 0广告 1客服 2资料 3VIP等级 4VIP每日 5每日任务 6每周任务
  value: integer('value').notNull().default(0), // VIP 等级等
  rewardType: smallint('reward_type').notNull().default(0),
  rewardValue: integer('reward_value').notNull().default(0),
  num: integer('num').notNull().default(1),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 用户改昵称记录（对齐 NicknameRecordModel）
export const mhNicknameRecord = pgTable('mh_nickname_record', {
  nicknameRecordId: bigint('nickname_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_nickname_record_nickname_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  oldNickname: varchar('old_nickname', { length: 64 }).notNull().default(''),
  newNickname: varchar('new_nickname', { length: 64 }).notNull().default(''),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 大富翁用户行动次数；任务发步数写入
export const mhMonopolyUser = pgTable('mh_monopoly_user', {
  monopolyUserId: bigint('monopoly_user_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_user_monopoly_user_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  monopolyId: bigint('monopoly_id', { mode: 'number' }).notNull().default(0),
  monopolyNum: integer('monopoly_num').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhMonopolyStepLog = pgTable('mh_monopoly_step_log', {
  monopolyStepLogId: bigint('monopoly_step_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_step_log_monopoly_step_log_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  taskId: bigint('task_id', { mode: 'number' }).notNull().default(0),
  type: smallint('type').notNull().default(1), // 1加 2减
  before: integer('before').notNull().default(0),
  after: integer('after').notNull().default(0),
  num: integer('num').notNull().default(0),
  sourceId: integer('source_id').notNull().default(0),
  introduce: text('introduce'),
  boundlessId: bigint('boundless_id', { mode: 'number' }).notNull().default(0),
  monopolyId: bigint('monopoly_id', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 玩家单局落点；status=0 待结算奖励（前进/后退链）
export const mhMonopolyUserGame = pgTable('mh_monopoly_user_game', {
  gameId: bigint('game_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_user_game_game_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  monopolyId: bigint('monopoly_id', { mode: 'number' }).notNull().default(0),
  diceNum: integer('dice_num'),
  totalGrid: integer('total_grid'),
  thisGrid: integer('this_grid'),
  points: integer('points'),
  gameOver: smallint('game_over').notNull().default(0), // 0否 1已结束
  status: smallint('status').notNull().default(0), // 0未结算 1已结算
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 大富翁玩法奖励流水
export const mhMonopolyLog = pgTable('mh_monopoly_log', {
  monopolyLogId: bigint('monopoly_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_log_monopoly_log_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  monopolyId: bigint('monopoly_id', { mode: 'number' }).notNull().default(0),
  gameId: bigint('game_id', { mode: 'number' }),
  gridNum: integer('grid_num'),
  diceNum: integer('dice_num'),
  type: smallint('type').notNull().default(0), // 0无 1前进 2后退 3积分 4平台币 5商品 6券 7次数 8无限赏 9盲盒币
  value: integer('value').notNull().default(0),
  num: integer('num').notNull().default(0),
  points: integer('points').notNull().default(0),
  pointsNum: integer('points_num'),
  integralNum: integer('integral_num'),
  price: integer('price'),
  costPrice: integer('cost_price'),
  recoveryPrice: integer('recovery_price'),
  couponId: bigint('coupon_id', { mode: 'number' }),
  boxCoinNum: integer('box_coin_num').notNull().default(0),
  lotteryNum: integer('lottery_num').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
  date: date('date'),
})

// 大富翁奖励的无限赏免费抽次数
export const mhMonopolyLottery = pgTable('mh_monopoly_lottery', {
  lotteryId: bigint('lottery_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_monopoly_lottery_lottery_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  monopolyId: bigint('monopoly_id', { mode: 'number' }),
  activityId: bigint('activity_id', { mode: 'number' }),
  lotteryNum: integer('lottery_num'),
  type: smallint('type'), // 8 无限赏
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 平台币储值面额（对齐 RechargeOptionsModel / mh_recharge_options）
export const mhRechargeOptions = pgTable('mh_recharge_options', {
  rechargeOptionsId: bigint('recharge_options_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_recharge_options_recharge_options_id_seq'::regclass)`),
  rechargeOptions: integer('recharge_options').notNull().default(0), // 金额（分）
  giftOptions: integer('gift_options').notNull().default(0), // 赠送金额（分）
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 赏品赠送主单（对齐 GiveOrderModel / mh_give_order）
export const mhGiveOrder = pgTable('mh_give_order', {
  giveOrderId: bigint('give_order_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_give_order_give_order_id_seq'::regclass)`),
  giveUid: bigint('give_uid', { mode: 'number' }).notNull().default(0),
  receiveUid: bigint('receive_uid', { mode: 'number' }).notNull().default(0),
  num: integer('num').notNull().default(0),
  totalCostPrice: bigint('total_cost_price', { mode: 'number' }).notNull().default(0), // 分
  totalRecoveryPrice: bigint('total_recovery_price', { mode: 'number' }).notNull().default(0), // 分
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 赏品赠送明细（对齐 GiveOrderRecordModel / mh_give_order_record）
export const mhGiveOrderRecord = pgTable('mh_give_order_record', {
  giveOrderRecordId: bigint('give_order_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_give_order_record_give_order_record_id_seq'::regclass)`),
  giveOrderId: bigint('give_order_id', { mode: 'number' }).notNull().default(0),
  giveUid: bigint('give_uid', { mode: 'number' }).notNull().default(0),
  givePrizeBagId: bigint('give_prize_bag_id', { mode: 'number' }).notNull().default(0),
  receiveUid: bigint('receive_uid', { mode: 'number' }).notNull().default(0),
  receivePrizeBagId: bigint('receive_prize_bag_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 邀请码绑定优惠券配置（对齐 InviteCodeCouponsModel：invite_code/coupon_id/num/create_time）
export const mhInviteCodeCoupons = pgTable('mh_invite_code_coupons', {
  inviteCodeCouponsId: bigint('invite_code_coupons_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_invite_code_coupons_invite_code_coupons_id_seq'::regclass)`),
  inviteCode: varchar('invite_code', { length: 16 }).notNull().default(''),
  couponId: bigint('coupon_id', { mode: 'number' }).notNull().default(0),
  num: integer('num').notNull().default(0),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 优惠券兑换码（对齐 26-02-27_coupon_redemption.sql；tinyint→smallint，datetime→timestamptz 可空无默认）
export const mhCouponRedemptionCode = pgTable('mh_coupon_redemption_code', {
  couponRedemptionCodeId: bigint('coupon_redemption_code_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_coupon_redemption_code_coupon_redemption_code_id_seq'::regclass)`),
  couponId: bigint('coupon_id', { mode: 'number' }).notNull().default(0),
  num: integer('num').notNull().default(1),
  redemptionCode: varchar('redemption_code', { length: 8 }).notNull().default(''),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
}, t => [index('mh_coupon_redemption_code_redemption_code_idx').on(t.redemptionCode)])

// 优惠券兑换记录
export const mhCouponRedemptionRecord = pgTable('mh_coupon_redemption_record', {
  couponRedemptionRecordId: bigint('coupon_redemption_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_coupon_redemption_record_coupon_redemption_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull(),
  couponId: bigint('coupon_id', { mode: 'number' }).notNull(),
  redemptionCode: varchar('redemption_code', { length: 8 }).notNull(),
  num: integer('num').notNull().default(1),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 流水排行榜活动（对齐 26-05-06_flow.sql / FlowRankingModel）
export const mhFlowRanking = pgTable('mh_flow_ranking', {
  flowRankingId: bigint('flow_ranking_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_flow_ranking_flow_ranking_id_seq'::regclass)`),
  title: varchar('title', { length: 60 }).notNull().default(''),
  startTime: timestamp('start_time', { withTimezone: true }),
  endTime: timestamp('end_time', { withTimezone: true }),
  isOpen: smallint('is_open').notNull().default(0), // 是否发放奖励 1是0否
  isRelease: smallint('is_release').notNull().default(0), // 0下架1上架
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 流水排行榜奖励；reward_value 存 goods_id/coupon_id/分值字串（varchar 对齐 SQL）
export const mhFlowRankingReward = pgTable('mh_flow_ranking_reward', {
  flowRankingRewardId: bigint('flow_ranking_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_flow_ranking_reward_flow_ranking_reward_id_seq'::regclass)`),
  flowRankingId: bigint('flow_ranking_id', { mode: 'number' }).notNull().default(0),
  rankingNum: smallint('ranking_num').notNull().default(0), // 排名
  rewardType: smallint('reward_type').notNull().default(0), // 1预留 2福利赠送 3商品 4优惠券
  rewardCoinType: smallint('reward_coin_type').notNull().default(1), // 1平台币 3盲盒币（reward_type=2）
  rewardValue: varchar('reward_value', { length: 20 }).notNull().default(''),
  num: smallint('num').notNull().default(1),
  status: smallint('status').notNull().default(0), // 0正常 1删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

// 流水排行奖励领取记录（对齐 26-05-06_flow.sql）
export const mhFlowRankingRewardRecord = pgTable('mh_flow_ranking_reward_record', {
  flowRankingRewardRecordId: bigint('flow_ranking_reward_record_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_flow_ranking_reward_record_flow_ranking_reward_record_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  flowRankingId: bigint('flow_ranking_id', { mode: 'number' }).notNull().default(0),
  flowRankingRewardId: bigint('flow_ranking_reward_id', { mode: 'number' }).notNull().default(0),
  rankingNum: smallint('ranking_num').notNull().default(0),
  customData: text('custom_data').notNull().default(''),
  createTime: timestamp('create_time', { withTimezone: true }),
})
