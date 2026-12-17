import { sql } from 'drizzle-orm'
import { bigint, integer, numeric, pgTable, smallint, text, timestamp, varchar } from 'drizzle-orm/pg-core'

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
  usableMode: smallint('usable_mode').notNull().default(1), // 1禁用名单 2允许名单
  banLimitedIds: text('ban_limited_ids').notNull().default(''), // JSON 一番赏 id 列表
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

// 平台币流水；source_id=2 购买一番赏抵扣
export const mhIntegralLog = pgTable('mh_integral_log', {
  integralLogId: bigint('integral_log_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_integral_log_integral_log_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  type: smallint('type').notNull().default(0), // 1加 2减
  before: bigint('before', { mode: 'number' }).notNull().default(0),
  num: bigint('num', { mode: 'number' }).notNull().default(0),
  after: bigint('after', { mode: 'number' }).notNull().default(0),
  introduce: varchar('introduce', { length: 255 }).notNull().default(''),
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
  sourceId: integer('source_id').notNull().default(0),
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
  sourceId: integer('source_id').notNull().default(0),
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
  name: varchar('name', { length: 128 }).notNull().default(''),
  img: varchar('img', { length: 255 }).notNull().default(''),
  weigh: integer('weigh').notNull().default(0),
  startDate: timestamp('start_date', { withTimezone: true }),
  endDate: timestamp('end_date', { withTimezone: true }),
  status: smallint('status').notNull().default(0),
})

export const mhExhibitionGoods = pgTable('mh_exhibition_goods', {
  exhibitionGoodsId: bigint('exhibition_goods_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_exhibition_goods_exhibition_goods_id_seq'::regclass)`),
  exhibitionId: bigint('exhibition_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  status: smallint('status').notNull().default(0),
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

// 心愿展馆：下单点亮用到的最小集
export const mhUserWishExhibitionRecords = pgTable('mh_user_wish_exhibition_records', {
  userWishExhibitionRecordsId: bigint('user_wish_exhibition_records_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_wish_exhibition_records_user_wish_exhibition_records_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  wishExhibitionId: bigint('wish_exhibition_id', { mode: 'number' }).notNull().default(0),
  wishExhibitionBindId: bigint('wish_exhibition_bind_id', { mode: 'number' }).notNull().default(0),
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0),
  playType: smallint('play_type').notNull().default(0),
  status: smallint('status').notNull().default(0), // 0进行中 1完成
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhUserWishExhibitionSelectGoodsRecords = pgTable('mh_user_wish_exhibition_select_goods_records', {
  userSelectGoodsRecordsId: bigint('user_select_goods_records_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_wish_exhibition_select_goods_records_user_select_goods_records_id_seq'::regclass)`),
  userWishExhibitionRecordsId: bigint('user_wish_exhibition_records_id', { mode: 'number' }).notNull().default(0),
  goodsId: bigint('goods_id', { mode: 'number' }).notNull().default(0),
  level: integer('level').notNull().default(0),
  status: smallint('status').notNull().default(2), // 0已点亮 1预点亮 2待点亮
  createTime: timestamp('create_time', { withTimezone: true }), // 旧 getNotLightupNum/getLightupGoodsIds 按当日过滤
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhWishExhibition = pgTable('mh_wish_exhibition', {
  wishExhibitionId: bigint('wish_exhibition_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_wish_exhibition_wish_exhibition_id_seq'::regclass)`),
  status: smallint('status').notNull().default(0),
})

export const mhWishExhibitionReward = pgTable('mh_wish_exhibition_reward', {
  wishExhibitionRewardId: bigint('wish_exhibition_reward_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_wish_exhibition_reward_wish_exhibition_reward_id_seq'::regclass)`),
  wishExhibitionId: bigint('wish_exhibition_id', { mode: 'number' }).notNull().default(0),
  rewardType: smallint('reward_type').notNull().default(0),
  rewardValue: bigint('reward_value', { mode: 'number' }).notNull().default(0),
  num: integer('num').notNull().default(0),
  rewardCoinType: smallint('reward_coin_type').notNull().default(0),
  status: smallint('status').notNull().default(0),
})

export const mhUserWishExhibitionRewardReceiveRecords = pgTable('mh_user_wish_exhibition_reward_receive_records', {
  userWishExhibitionRewardReceiveRecordsId: bigint('user_wish_exhibition_reward_receive_records_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_user_wish_exhibition_reward_receive_records_user_wish_exhibition_reward_receive_records_id_seq'::regclass)`),
  uid: bigint('uid', { mode: 'number' }).notNull().default(0),
  wishExhibitionId: bigint('wish_exhibition_id', { mode: 'number' }).notNull().default(0),
  wishExhibitionBindId: bigint('wish_exhibition_bind_id', { mode: 'number' }).notNull().default(0),
  masterId: bigint('master_id', { mode: 'number' }).notNull().default(0),
  rewardType: smallint('reward_type').notNull().default(0),
  rewardValue: bigint('reward_value', { mode: 'number' }).notNull().default(0),
  num: integer('num').notNull().default(0),
  rewardCoinType: smallint('reward_coin_type').notNull().default(0),
  customData: text('custom_data').notNull().default(''),
  createTime: timestamp('create_time', { withTimezone: true }),
})

// 赛季主表；is_open_season=1 时 saveUserDayExpenditure 写用户赛季流水
export const mhSeason = pgTable('mh_season', {
  seasonId: bigint('season_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_season_season_id_seq'::regclass)`),
  title: varchar('title', { length: 128 }).notNull().default(''),
  startTime: timestamp('start_time', { withTimezone: true }),
  endTime: timestamp('end_time', { withTimezone: true }),
  status: smallint('status').notNull().default(0), // 0正常 1删除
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
