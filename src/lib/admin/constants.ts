// 对齐旧后台 Model 常量，供首页看板聚合使用

export const COMMON_USER = 0
export const STATUS_NORMAL = 0

export const ORDER_SOURCE = {
  boundless: 1,
  limited: 2,
  mall: 3,
  diy: 4,
  stages: 5,
  casing: 6,
  golden: 7,
  king: 8,
  touch: 9,
} as const

export const ORDER_SOURCE_KEYS = [
  'mall',
  'limited',
  'boundless',
  'diy',
  'stages',
  'casing',
  'golden',
  'king',
  'touch',
] as const

export type OrderSourceKey = (typeof ORDER_SOURCE_KEYS)[number]

export const BAG_ACTION = {
  normal: 0,
  lock: 1,
  cloudSend: 2,
  give: 3,
  send: 4,
  unbox: 5,
  goodsBox: 7,
  del: 30, // 删除
  market: 50,
  marketBuyout: 51,
  pending: 60,
  pendingSaleSuccess: 61,
} as const

export const BAG_SOURCE = {
  boundless: 1,
  limited: 2,
  mall: 3,
  diy: 4,
  stages: 5,
  casing: 6,
  give: 8,
  wish: 9,
  goldenKey: 11,
  king: 12,
  touch: 13,
  vipLevel: 17,
  task: 18,
  game: 19, // 大富翁
  pointsMall: 20,
  diamondMall: 23,
  dayMilkSubsidy: 25,
  weekMilkSubsidy: 26,
  market: 52, // 市集上架来源
} as const

export const INTEGRAL_LOG = {
  refundGoods: 7, // 退货；give 统计 SQL 排除
  activitySend: 12,
  platformRecharge: 13,
  seasonReward: 14,
  milkSubsidy: 15,
  kingCommission: 19,
  boxActivityReward: 21,
  signInReward: 22, // getSale 活动赠币含签到；列表 SQL 不含（对齐旧 PHP 差异）
  gameReward: 24,
  vipDailyReward: 25,
  exhibitionReward: 26,
  rankingReward: 27,
  wishExhibitionReward: 28,
  dayMilkSubsidy: 29,
  weekMilkSubsidy: 30,
  flowRankingReward: 31,
} as const

export const PAY_MODE = {
  integral: 1,
  cash: 2,
  boxCoin: 3,
  gameCoin: 4,
} as const

export const IS_REFUND_NO = 0
export const TOUCH_GAME_IS_END_NO = 0
export const MARKET_STATUS_SOLD = 1

export const BOX_COIN_LOG = {
  activitySend: 1,
  gameReward: 10,
  seasonReward: 11,
  milkSubsidy: 12,
  boxActivityReward: 13,
  exhibitionReward: 19,
  rankingReward: 20,
  wishExhibitionReward: 21,
  dayMilkSubsidy: 22,
  weekMilkSubsidy: 23,
  flowRankingReward: 24,
} as const

export const PENDING_SALE_STATUS = {
  approved: 1,
  trading: 4,
  success: 5,
} as const

export const RECHARGE_SOURCE_TOPUP = 1
export const IS_PAY_YES = 1
export const NOT_SEND = 0
export const NOT_RECEIVE = 0
export const IS_FAILED_NO = 0

/** 东八区墙钟，DATE() 对齐旧 Laravel PRC */
export const APP_TZ = 'Asia/Shanghai'
