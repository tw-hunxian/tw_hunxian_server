import 'server-only'
import { and, asc, count, desc, eq, gte, lt, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhBoundlessOrder,
  mhBoundlessPrize,
  mhBoutique,
  mhBoxActivity,
  mhBoxActivityBind,
  mhBoxActivityRecord,
  mhBoxActivityReward,
  mhCoupon,
  mhGoods,
  mhUser,
  mhUserLotteryNum,
} from '@/db/schema'
import { getUserReceiveBadgePicMap } from '@/lib/client/badge'
import {
  calcDiscountPriceYuan,
  ceilToFenOrYuan,
  fenToYuan,
  getFullPath,
  getSourceDomainName,
  intToPercentage,
} from '@/lib/client/format'
import { getHongKongDateString, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

function formatHongKongTime(date: Date | null): string {
  if (!date) return ''
  return toHongKongTimestamp(date).replace('T', ' ').slice(0, 19) // YYYY-MM-DD HH:mm:ss，对齐旧 MySQL datetime
}

const IS_RELEASE_HIDE = 0
const IS_RELEASE_SHOW = 1
const STATUS_DELETE = 1
const STATUS_NORMAL = 0
const BOUTIQUE_KEY_BOUNDLESS = 'boundless'
const PLAY_TYPE_BOUNDLESS = 1 // UserLotteryNumModel::PLAY_TYPE_BOUNDLESS
const BOX_TYPE_BOUNDLESS = 1
const REWARD_TYPE_PERCENT = 1
const REWARD_TYPE_COIN = 2
const REWARD_TYPE_GOODS = 3
const REWARD_TYPE_COUPON = 4
const REWARD_TYPE_GUARANTEE = 5
// reward_value 库内 varchar，join bigint 主键时显式转换
const rewardValueAsBigint = sql`${mhBoxActivityReward.rewardValue}::bigint`

export class BoundlessError extends Error {
  constructor(message: string) {
    super(message)
  }
}

async function incrBoundlessHot(boundlessId: number, baseHot: number): Promise<number> {
  const redis = getRedis()
  const key = buildRedisKey(`box:hot:boundless:${boundlessId}`)
  try {
    const next = await redis.incr(key)
    if (next === 1 && baseHot > 0) {
      await redis.set(key, String(baseHot + 1))
      return baseHot + 1
    }
    return Math.max(next, baseHot)
  } catch {
    return baseHot
  }
}

export async function getBoundlessLevels() {
  const rows = await db
    .select({
      boutique_id: mhBoutique.boutiqueId,
      level_key: mhBoutique.levelKey,
      level_name: mhBoutique.levelName,
    })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_BOUNDLESS))
    .orderBy(asc(mhBoutique.boutiqueId))

  return rows.map(r => ({
    level_key: r.level_key,
    level_name: r.level_name,
  }))
}

async function requireReleasedBoundless(boundlessId: number) {
  const [row] = await db.select().from(mhBoundless).where(eq(mhBoundless.boundlessId, boundlessId)).limit(1)
  if (!row || row.isRelease === IS_RELEASE_HIDE || row.status === STATUS_DELETE) {
    throw new BoundlessError('無限賞未上架')
  }
  return row
}

async function getFreeLotteryNum(uid: number, boundlessId: number): Promise<number> {
  if (uid < 1) return 0
  const [row] = await db
    .select({ num: mhUserLotteryNum.num })
    .from(mhUserLotteryNum)
    .where(and(
      eq(mhUserLotteryNum.uid, uid),
      eq(mhUserLotteryNum.masterId, boundlessId),
      eq(mhUserLotteryNum.playType, PLAY_TYPE_BOUNDLESS),
    ))
    .limit(1)
  return Number(row?.num ?? 0)
}

// 对齐 BoxActivityModel::getBoxActivityInfo + BoxActivityService::getBoxActivityReward
async function getBoxActivityReward(masterId: number, boxType: number, domain: string) {
  const [boxActivity] = await db
    .select({
      boxActivityId: mhBoxActivity.boxActivityId,
      rewardType: mhBoxActivity.rewardType,
      rewardCoinType: mhBoxActivity.rewardCoinType,
    })
    .from(mhBoxActivityBind)
    .innerJoin(mhBoxActivity, eq(mhBoxActivity.boxActivityId, mhBoxActivityBind.boxActivityId))
    .where(and(
      eq(mhBoxActivityBind.masterId, masterId),
      eq(mhBoxActivityBind.status, STATUS_NORMAL),
      eq(mhBoxActivity.boxType, boxType),
      eq(mhBoxActivity.isRelease, IS_RELEASE_SHOW),
      eq(mhBoxActivity.status, STATUS_NORMAL),
    ))
    .limit(1)

  if (!boxActivity) return {}

  const boxActivityId = boxActivity.boxActivityId
  const rewardType = Number(boxActivity.rewardType)
  const data: {
    box_activity_id: number
    reward_type: number
    coin_type: number
    reward_list: unknown[]
  } = {
    box_activity_id: boxActivityId,
    reward_type: rewardType,
    coin_type: Number(boxActivity.rewardCoinType),
    reward_list: [],
  }

  if (rewardType === REWARD_TYPE_PERCENT || rewardType === REWARD_TYPE_COIN) {
    const rows = await db
      .select({
        rewardCondition: mhBoxActivityReward.rewardCondition,
        rewardValue: mhBoxActivityReward.rewardValue,
        maxRewardNum: mhBoxActivityReward.maxRewardNum,
      })
      .from(mhBoxActivityReward)
      .where(and(
        eq(mhBoxActivityReward.boxActivityId, boxActivityId),
        eq(mhBoxActivityReward.status, STATUS_NORMAL),
      ))
    data.reward_list = rows.map(r => ({
      reward_condition: r.rewardCondition,
      reward_value: r.rewardValue,
      max_reward_num: r.maxRewardNum,
    }))
    return data
  }

  if (rewardType === REWARD_TYPE_GOODS) {
    const rows = await db
      .select({
        rewardCondition: mhBoxActivityReward.rewardCondition,
        rewardValue: mhBoxActivityReward.rewardValue,
        maxRewardNum: mhBoxActivityReward.maxRewardNum,
        goodsId: mhGoods.goodsId,
        name: mhGoods.name,
        coverPic: mhGoods.coverPic,
        price: mhGoods.price,
        costPrice: mhGoods.costPrice,
        recoveryPrice: mhGoods.recoveryPrice,
        goodsType: mhGoods.goodsType,
      })
      .from(mhBoxActivityReward)
      .leftJoin(mhGoods, eq(mhGoods.goodsId, rewardValueAsBigint))
      .where(and(
        eq(mhBoxActivityReward.boxActivityId, boxActivityId),
        eq(mhBoxActivityReward.status, STATUS_NORMAL),
      ))
    data.reward_list = rows.map(r => ({
      reward_condition: r.rewardCondition,
      reward_value: r.rewardValue,
      max_reward_num: r.maxRewardNum,
      goods_id: r.goodsId,
      name: r.name ?? '',
      cover_pic: getFullPath(r.coverPic, domain),
      price: fenToYuan(r.price),
      cost_price: fenToYuan(r.costPrice),
      recovery_price: fenToYuan(r.recoveryPrice),
      goods_type: r.goodsType,
    }))
    return data
  }

  if (rewardType === REWARD_TYPE_COUPON) {
    const rows = await db
      .select({
        rewardCondition: mhBoxActivityReward.rewardCondition,
        rewardValue: mhBoxActivityReward.rewardValue,
        maxRewardNum: mhBoxActivityReward.maxRewardNum,
        num: mhBoxActivityReward.num,
        couponId: mhCoupon.couponId,
        name: mhCoupon.name,
        attrType: mhCoupon.attrType,
        attrValue: mhCoupon.attrValue,
        minPrice: mhCoupon.minPrice,
      })
      .from(mhBoxActivityReward)
      .leftJoin(mhCoupon, eq(mhCoupon.couponId, rewardValueAsBigint))
      .where(and(
        eq(mhBoxActivityReward.boxActivityId, boxActivityId),
        eq(mhBoxActivityReward.status, STATUS_NORMAL),
      ))
    data.reward_list = rows.map(r => ({
      reward_condition: r.rewardCondition,
      reward_value: r.rewardValue,
      max_reward_num: r.maxRewardNum,
      num: r.num,
      coupon_id: r.couponId,
      name: r.name ?? '',
      attr_type: r.attrType,
      attr_value: Number(r.attrType) === 1 ? fenToYuan(r.attrValue) : r.attrValue,
      min_price: fenToYuan(r.minPrice),
    }))
    return data
  }

  if (rewardType === REWARD_TYPE_GUARANTEE) {
    const rows = await db
      .select({
        rewardCondition: mhBoxActivityReward.rewardCondition,
        rewardValue: mhBoxActivityReward.rewardValue,
        maxRewardNum: mhBoxActivityReward.maxRewardNum,
        coherentNum: mhBoxActivityReward.coherentNum,
        goodsId: mhGoods.goodsId,
        name: mhGoods.name,
        coverPic: mhGoods.coverPic,
        price: mhGoods.price,
        costPrice: mhGoods.costPrice,
        recoveryPrice: mhGoods.recoveryPrice,
      })
      .from(mhBoxActivityReward)
      .leftJoin(mhGoods, eq(mhGoods.goodsId, rewardValueAsBigint))
      .where(and(
        eq(mhBoxActivityReward.boxActivityId, boxActivityId),
        eq(mhBoxActivityReward.status, STATUS_NORMAL),
      ))
    data.reward_list = rows.map(r => ({
      reward_condition: r.rewardCondition,
      reward_value: r.rewardValue,
      max_reward_num: r.maxRewardNum,
      coherent_num: r.coherentNum,
      goods_id: r.goodsId,
      name: r.name ?? '',
      cover_pic: getFullPath(r.coverPic, domain),
      price: fenToYuan(r.price),
      cost_price: fenToYuan(r.costPrice),
      recovery_price: fenToYuan(r.recoveryPrice),
    }))
    return data
  }

  return data
}

// GET detail — 对齐 BoundlessController::detail（心愿 FAB 本批仍简化）
export async function getBoundlessDetail(boundlessId: number, uid = 0) {
  const box = await requireReleasedBoundless(boundlessId)
  const domain = await getSourceDomainName()
  const hotValue = await incrBoundlessHot(boundlessId, Number(box.hotValue ?? 0))

  const priceFen = Number(box.price)
  const rate = Number(box.discountsRate ?? 0)
  // 有折扣：折后单价再乘连抽；无折扣：dis_single 走 ceil，连抽走 fenToYuan(price*n)
  const disSingle = rate > 0
    ? calcDiscountPriceYuan(priceFen, rate)
    : ceilToFenOrYuan(priceFen, true)
  const disThree = rate > 0 ? Number((disSingle * 3).toFixed(2)) : fenToYuan(priceFen * 3)
  const disTen = rate > 0 ? Number((disSingle * 10).toFixed(2)) : fenToYuan(priceFen * 10)
  const disThirty = rate > 0 ? Number((disSingle * 30).toFixed(2)) : fenToYuan(priceFen * 30)

  const levels = await getBoundlessLevels()
  const prizeRows = await db
    .select({
      boundless_prize_id: mhBoundlessPrize.boundlessPrizeId,
      goods_id: mhBoundlessPrize.goodsId,
      level: mhBoundlessPrize.level,
      probability: mhBoundlessPrize.probability,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
      is_presale: mhGoods.isPresale,
    })
    .from(mhBoundlessPrize)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhBoundlessPrize.goodsId))
    .where(and(
      eq(mhBoundlessPrize.boundlessId, boundlessId),
      eq(mhBoundlessPrize.status, STATUS_NORMAL),
    ))
    .orderBy(desc(mhGoods.price), asc(mhBoundlessPrize.boundlessPrizeId))

  const levelMap = new Map<number, {
    level_key: number
    level_name: string
    probability: number
    prize_list: unknown[]
  }>()
  for (const lv of levels) {
    levelMap.set(lv.level_key, {
      level_key: lv.level_key,
      level_name: lv.level_name,
      probability: 0,
      prize_list: [],
    })
  }

  for (const prize of prizeRows) {
    const bucket = levelMap.get(Number(prize.level))
    if (!bucket) continue
    const pct = intToPercentage(prize.probability)
    bucket.probability = Number((bucket.probability + pct).toFixed(3))
    bucket.prize_list.push({
      boundless_prize_id: prize.boundless_prize_id,
      goods_id: prize.goods_id,
      level: prize.level,
      probability: pct,
      name: prize.name ?? '',
      cover_pic: getFullPath(prize.cover_pic, domain),
      price: fenToYuan(prize.price),
      cost_price: fenToYuan(prize.cost_price),
      recovery_price: fenToYuan(prize.recovery_price),
      goods_type: prize.goods_type,
      is_presale: prize.is_presale,
    })
  }

  return {
    box: {
      boundless_id: box.boundlessId,
      name: box.name,
      cover_pic: getFullPath(box.coverPic, domain),
      big_pic: getFullPath(box.bigPic, domain),
      price: fenToYuan(priceFen),
      discounts_rate: rate,
      hot_value: hotValue,
      free_lottery_num: await getFreeLotteryNum(uid, boundlessId),
      // 心愿展馆 FAB 本批跳过，占位对齐旧字段
      is_wish_exhibition: false,
      select_goods_total: 0,
      light_up_num: 0,
    },
    pay_price: {
      single_price: fenToYuan(priceFen),
      dis_single_price: disSingle,
      three_price: fenToYuan(priceFen * 3),
      dis_three_price: disThree,
      ten_price: fenToYuan(priceFen * 10),
      dis_ten_price: disTen,
      thirty_price: fenToYuan(priceFen * 30),
      dis_thirty_price: disThirty,
    },
    level_prize_list: Array.from(levelMap.values()),
    box_activity_reward: await getBoxActivityReward(boundlessId, BOX_TYPE_BOUNDLESS, domain),
  }
}

// GET progressBar — 对齐 BoundlessController::progressBar
export async function getBoundlessProgressBar(boundlessId: number, uid = 0) {
  await requireReleasedBoundless(boundlessId)

  // 对齐 getBoxBindActivity：取该盒最新上架绑定活动
  const [bindActivity] = await db
    .select({
      boxActivityId: mhBoxActivity.boxActivityId,
      releaseTime: mhBoxActivity.releaseTime,
    })
    .from(mhBoxActivity)
    .innerJoin(mhBoxActivityBind, eq(mhBoxActivityBind.boxActivityId, mhBoxActivity.boxActivityId))
    .where(and(
      eq(mhBoxActivityBind.masterId, boundlessId),
      eq(mhBoxActivity.boxType, BOX_TYPE_BOUNDLESS),
      eq(mhBoxActivity.isRelease, IS_RELEASE_SHOW),
      eq(mhBoxActivity.status, STATUS_NORMAL),
      eq(mhBoxActivityBind.status, STATUS_NORMAL),
    ))
    .orderBy(desc(mhBoxActivity.boxActivityId))
    .limit(1)

  if (!bindActivity) throw new BoundlessError('活動未找到')

  // 对齐 getRewardData：奖励行 + 活动上架校验
  const [reward] = await db
    .select({
      rewardCondition: mhBoxActivityReward.rewardCondition,
      maxRewardNum: mhBoxActivityReward.maxRewardNum,
      coherentNum: mhBoxActivityReward.coherentNum,
    })
    .from(mhBoxActivityReward)
    .innerJoin(mhBoxActivity, eq(mhBoxActivity.boxActivityId, mhBoxActivityReward.boxActivityId))
    .where(and(
      eq(mhBoxActivityReward.boxActivityId, bindActivity.boxActivityId),
      eq(mhBoxActivityReward.status, STATUS_NORMAL),
      eq(mhBoxActivity.isRelease, IS_RELEASE_SHOW),
      eq(mhBoxActivity.status, STATUS_NORMAL),
    ))
    .limit(1)

  if (!reward) throw new BoundlessError('活動未找到')

  let progress = 0
  let isShowProgress = 1

  if (uid > 0) {
    const [lastRec] = await db
      .select({ sonOrderId: mhBoxActivityRecord.sonOrderId })
      .from(mhBoxActivityRecord)
      .where(and(
        eq(mhBoxActivityRecord.uid, uid),
        eq(mhBoxActivityRecord.boxActivityId, bindActivity.boxActivityId),
        eq(mhBoxActivityRecord.masterId, boundlessId),
      ))
      .orderBy(desc(mhBoxActivityRecord.boxActivityRecordId))
      .limit(1)
    const sonOrderId = Number(lastRec?.sonOrderId ?? 0)
    const rewardCondition = Number(reward.rewardCondition)
    const releaseTs = bindActivity.releaseTime
      ? toHongKongTimestamp(bindActivity.releaseTime)
      : toHongKongTimestamp(new Date(0))

    // 连续未出「保底等级以上」赏品的抽数；起点为上次保底发奖子单或活动上架后
    const rows = await db.execute(sql`
      SELECT count(1)::int AS progress
      FROM mh_boundless_order
      WHERE uid = ${uid}
        AND boundless_id = ${boundlessId}
        AND create_time >= ${releaseTs}::timestamptz
        AND boundless_order_id > COALESCE((
          SELECT bo.boundless_order_id
          FROM mh_boundless_order AS bo
          INNER JOIN mh_boundless_prize AS bp ON bo.boundless_prize_id = bp.boundless_prize_id
          WHERE bo.uid = ${uid}
            AND bo.boundless_id = ${boundlessId}
            AND bp.level > ${rewardCondition}
            AND bo.boundless_order_id > ${sonOrderId}
          ORDER BY bo.boundless_order_id DESC
          LIMIT 1
        ), ${sonOrderId})
    `)
    const row = rows.rows[0] as { progress?: number | string } | undefined
    progress = Number(row?.progress ?? 0)

    const maxRewardNum = Number(reward.maxRewardNum)
    if (maxRewardNum > 0) {
      const todayStart = `${getHongKongDateString()}T00:00:00+08:00`
      const [todayRow] = await db
        .select({ cnt: count() })
        .from(mhBoxActivityRecord)
        .where(and(
          eq(mhBoxActivityRecord.uid, uid),
          eq(mhBoxActivityRecord.boxActivityId, bindActivity.boxActivityId),
          eq(mhBoxActivityRecord.masterId, boundlessId),
          gte(mhBoxActivityRecord.createTime, new Date(todayStart)),
        ))
      if (Number(todayRow?.cnt ?? 0) >= maxRewardNum) {
        isShowProgress = 0 // 今日已达领取上限则隐藏进度条
      }
    }
  }

  return {
    is_show_progress: isShowProgress,
    progress,
    coherent_num: Number(reward.coherentNum ?? 0),
  }
}

async function getLastSortNum(boundlessId: number): Promise<number> {
  const [row] = await db
    .select({ sort_num: mhBoundlessOrder.sortNum })
    .from(mhBoundlessOrder)
    .leftJoin(mhBoundlessPrize, eq(mhBoundlessPrize.boundlessPrizeId, mhBoundlessOrder.boundlessPrizeId))
    .where(eq(mhBoundlessOrder.boundlessId, boundlessId))
    .orderBy(desc(mhBoundlessOrder.sortNum))
    .limit(1)
  return Number(row?.sort_num ?? 0)
}

// 对齐 BoundlessOrderModel::getPrevSortNum：按 sort_num 取同等级上一发
async function getPrevSortNum(boundlessId: number, level: number, sortNum: number): Promise<number> {
  const [row] = await db
    .select({ sort_num: mhBoundlessOrder.sortNum })
    .from(mhBoundlessOrder)
    .leftJoin(mhBoundlessPrize, eq(mhBoundlessPrize.boundlessPrizeId, mhBoundlessOrder.boundlessPrizeId))
    .where(and(
      eq(mhBoundlessOrder.boundlessId, boundlessId),
      eq(mhBoundlessPrize.level, level),
      lt(mhBoundlessOrder.sortNum, sortNum),
    ))
    .orderBy(desc(mhBoundlessOrder.sortNum))
    .limit(1)
  return Number(row?.sort_num ?? 0)
}

// GET getPrizeGroupList — 对齐 BoundlessOrderModel::getPrizeGroupList + prizeGroupListHandle
export async function getBoundlessPrizeGroupList(boundlessId: number) {
  const rows = await db.execute(sql`
    SELECT b1.uid, b1.boundless_order_id, b1.nickname, b1.goods_id, b1.sort_num, b1.create_time,
           g.name, g.cover_pic, p.level
    FROM mh_boundless_order AS b1
    INNER JOIN (
      SELECT max(bo.boundless_order_id) AS boundless_order_id
      FROM mh_boundless_order AS bo
      LEFT JOIN mh_boundless_prize AS bp ON bp.boundless_prize_id = bo.boundless_prize_id
      WHERE bo.boundless_id = ${boundlessId}
      GROUP BY bp.level
    ) AS b2 ON b1.boundless_order_id = b2.boundless_order_id
    LEFT JOIN mh_goods AS g ON g.goods_id = b1.goods_id
    LEFT JOIN mh_boundless_prize AS p ON p.boundless_prize_id = b1.boundless_prize_id
    ORDER BY p.level DESC
  `)

  const list = (rows.rows as Array<{
    uid: number
    boundless_order_id: number
    nickname: string
    goods_id: number
    sort_num: number
    create_time: Date | string | null
    name: string | null
    cover_pic: string | null
    level: number | null
  }>)

  if (!list.length) return []

  const levels = await getBoundlessLevels()
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))
  const domain = await getSourceDomainName()
  const lastSortNum = await getLastSortNum(boundlessId)
  const badgeMap = await getUserReceiveBadgePicMap(list.map(v => Number(v.uid ?? 0)), domain)

  const out = []
  for (const val of list) {
    const level = Number(val.level ?? 0)
    const boundlessOrderId = Number(val.boundless_order_id)
    const sortNum = Number(val.sort_num ?? 0)
    const uid = Number(val.uid ?? 0)
    const prevSortNum = await getPrevSortNum(boundlessId, level, sortNum)
    const createTime = val.create_time instanceof Date
      ? val.create_time
      : (val.create_time ? new Date(val.create_time) : null)
    out.push({
      uid,
      boundless_order_id: boundlessOrderId,
      nickname: val.nickname || '',
      goods_id: Number(val.goods_id ?? 0),
      sort_num: sortNum,
      create_time: formatHongKongTime(createTime),
      name: val.name || '',
      cover_pic: getFullPath(val.cover_pic || '', domain),
      level,
      level_name: levelMap.get(level) ?? '未知',
      badge_pic: badgeMap.get(uid) || '',
      prev_interval: Math.abs(sortNum - prevSortNum),
      last_interval: Math.abs(lastSortNum - sortNum),
    })
  }
  return out
}

// GET getPrizeList — 对齐 BoundlessOrderModel::getPrizeList + prizeListHandle
export async function getBoundlessPrizeList(params: {
  page: number
  pageSize: number
  boundlessId: number
  level?: number
  scale?: number
}) {
  const page = Math.max(1, params.page)
  const pageSize = Math.min(Math.max(10, params.pageSize), 50)
  const level = params.level ?? -1
  const scale = params.scale ?? 0

  const conditions = [eq(mhBoundlessOrder.boundlessId, params.boundlessId)]
  if (scale > 0) conditions.push(sql`${mhBoundlessOrder.boundlessOrderId} <= ${scale}`)
  if (level >= 0) conditions.push(eq(mhBoundlessPrize.level, level))
  const where = and(...conditions)

  const [totalRow] = await db
    .select({ total: count() })
    .from(mhBoundlessOrder)
    .leftJoin(mhBoundlessPrize, eq(mhBoundlessPrize.boundlessPrizeId, mhBoundlessOrder.boundlessPrizeId))
    .where(where)

  const rows = await db
    .select({
      uid: mhBoundlessOrder.uid,
      boundless_order_id: mhBoundlessOrder.boundlessOrderId,
      order_id: mhBoundlessOrder.orderId,
      goods_id: mhBoundlessOrder.goodsId,
      sort_num: mhBoundlessOrder.sortNum,
      create_time: mhBoundlessOrder.createTime,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      level: mhBoundlessPrize.level,
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
      vip_level: mhUser.vipLevel,
    })
    .from(mhBoundlessOrder)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhBoundlessOrder.goodsId))
    .leftJoin(mhBoundlessPrize, eq(mhBoundlessPrize.boundlessPrizeId, mhBoundlessOrder.boundlessPrizeId))
    .leftJoin(mhUser, eq(mhUser.uid, mhBoundlessOrder.uid))
    .where(where)
    .orderBy(desc(mhBoundlessOrder.sortNum), desc(mhBoundlessOrder.boundlessOrderId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  const levels = await getBoundlessLevels()
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))
  const domain = await getSourceDomainName()
  const lastSortNum = await getLastSortNum(params.boundlessId)
  const badgeMap = await getUserReceiveBadgePicMap(rows.map(v => Number(v.uid ?? 0)), domain)

  const list = []
  for (const val of rows) {
    const lv = Number(val.level ?? 0)
    const sortNum = Number(val.sort_num ?? 0)
    const uid = Number(val.uid ?? 0)
    const prevSortNum = await getPrevSortNum(params.boundlessId, lv, sortNum)
    list.push({
      uid,
      boundless_order_id: Number(val.boundless_order_id),
      order_id: Number(val.order_id ?? 0),
      goods_id: Number(val.goods_id ?? 0),
      sort_num: sortNum,
      create_time: formatHongKongTime(val.create_time),
      name: val.name || '',
      cover_pic: getFullPath(val.cover_pic || '', domain),
      level: lv,
      level_name: levelMap.get(lv) ?? '未知',
      nickname: val.nickname || '',
      avatar: getFullPath(val.avatar || '', domain),
      vip_level: Number(val.vip_level ?? 0),
      badge_pic: badgeMap.get(uid) || '',
      prev_interval: Math.abs(sortNum - prevSortNum),
      last_interval: Math.abs(lastSortNum - sortNum),
      box_activity_reward: [], // 活动子单奖励未迁入
    })
  }

  return {
    total: Number(totalRow?.total ?? 0),
    list,
  }
}
