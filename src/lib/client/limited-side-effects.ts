import 'server-only'
import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoxCoinLog,
  mhCoupon,
  mhExhibition,
  mhExhibitionGoods,
  mhGoods,
  mhIntegralLog,
  mhMilkSubsidyRule,
  mhPointsLog,
  mhPrizeBag,
  mhSeason,
  mhSeasonUserExpenditure,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
  mhUserDayPlayExpenditure,
  mhUserExhibitionLightupRecords,
  mhUserExtend,
  mhUserProfitStatistics,
  mhUserStatistics,
  mhUserStatisticsLevel,
  mhUserWishExhibitionRecords,
  mhUserWishExhibitionRewardReceiveRecords,
  mhUserWishExhibitionSelectGoodsRecords,
  mhWishExhibition,
  mhWishExhibitionReward,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { getHongKongDateString, getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const SOURCE_LIMITED = 2
const PAY_MODE_INTEGRAL = 1
const PAY_MODE_CASH = 2
const PAY_MODE_BOX_COIN = 3
const PRICE_MILK_SUBSIDY_TYPE = 4
const STATUS_NORMAL = 0
const LIGHT_UP_YES = 0
const LIGHT_UP_PRE = 1
const LIGHT_UP_NO = 2
const WISH_IS_ING = 0
const WISH_IS_FINISH = 1
const SOURCE_WISH_EXHIBITION = 24
const COUPON_SOURCE_WISH = 17
const GOODS_TYPE_BOX = 4
const ACTION_STATUS_NORMAL = 0
const ACTION_STATUS_GOODSBOX = 7
const TYPE_ADD = 1
const INTEGRAL_WISH_REWARD = 28 // IntegralLogModel::WISH_EXHIBITION_REWARD
const POINTS_WISH_REWARD = 24 // PointsLogModel::WISH_EXHIBITION_REWARD
const BOX_COIN_WISH_REWARD = 21 // BoxCoinLogModel::WISH_EXHIBITION_REWARD
const REWARD_TYPE_PERCENTAGE = 6
const REWARD_COIN_INTEGRAL = 1
const REWARD_COIN_POINTS = 2
const REWARD_COIN_BOX = 3

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export async function setUserProfit(tx: Tx, uid: number, totalCostPrice: number, realPrice = 0) {
  const ymd = getHongKongDateString()
  const now = getHongKongNow()
  const profit = Math.trunc(realPrice - totalCostPrice)

  const [row] = await tx
    .select({ id: mhUserProfitStatistics.userProfitStatisticsId, dayProfit: mhUserProfitStatistics.dayProfit })
    .from(mhUserProfitStatistics)
    .where(and(eq(mhUserProfitStatistics.uid, uid), eq(mhUserProfitStatistics.date, ymd)))
    .limit(1)
  if (!row) {
    await tx.insert(mhUserProfitStatistics).values({
      uid,
      date: ymd,
      dayProfit: profit,
      updateTime: now,
    })
  } else {
    await tx
      .update(mhUserProfitStatistics)
      .set({ dayProfit: sql`${mhUserProfitStatistics.dayProfit} + ${profit}`, updateTime: now })
      .where(eq(mhUserProfitStatistics.userProfitStatisticsId, row.id))
  }

  const [ext] = await tx.select({ uid: mhUserExtend.uid }).from(mhUserExtend).where(eq(mhUserExtend.uid, uid)).limit(1)
  if (!ext) {
    await tx.insert(mhUserExtend).values({ uid, totalProfit: profit, updateTime: now })
  } else {
    await tx
      .update(mhUserExtend)
      .set({ totalProfit: sql`${mhUserExtend.totalProfit} + ${profit}`, updateTime: now })
      .where(eq(mhUserExtend.uid, uid))
  }

  const redis = getRedis()
  const totalKey = buildRedisKey(`user:profit:stats:${uid}`)
  await redis.hincrby(totalKey, 'day_profit', profit)
  await redis.hincrby(totalKey, 'total_profit', profit)
}

export async function saveUserDayExpenditure(
  tx: Tx,
  uid: number,
  realPrice: number,
  payMode: number,
  sourceId: number,
  totalCostPrice = 0,
) {
  await setUserProfit(tx, uid, totalCostPrice, realPrice)
  if (realPrice <= 0) return

  const today = getHongKongDateString()
  const now = getHongKongNow()

  // 流水补（奶补）：条件不满足只跳过本段，不阻断赛季补
  const [ruleExists] = await tx
    .select({ id: mhMilkSubsidyRule.milkSubsidyRuleId })
    .from(mhMilkSubsidyRule)
    .where(and(eq(mhMilkSubsidyRule.type, PRICE_MILK_SUBSIDY_TYPE), eq(mhMilkSubsidyRule.status, STATUS_NORMAL)))
    .limit(1)
  const milkSubsidyPlayType = await getConfigValue('milk_subsidy_play_type', '-1')
  const playTypes = milkSubsidyPlayType.split(',')
  if (ruleExists && (milkSubsidyPlayType === '0' || playTypes.includes(String(sourceId)))) {
    let price = 0
    let integral = 0
    let boxCoin = 0
    let gameCoin = 0
    if (payMode === PAY_MODE_CASH) price = realPrice
    else if (payMode === PAY_MODE_INTEGRAL) integral = realPrice
    else if (payMode === PAY_MODE_BOX_COIN) boxCoin = realPrice
    else if (payMode === 4) gameCoin = realPrice

    const [record] = await tx
      .select()
      .from(mhUserDayPlayExpenditure)
      .where(and(eq(mhUserDayPlayExpenditure.uid, uid), eq(mhUserDayPlayExpenditure.date, today)))
      .limit(1)

    if (!record) {
      await tx.insert(mhUserDayPlayExpenditure).values({
        uid, date: today, price, integral, boxCoin, gameCoin, status: 0, createTime: now,
      })
    } else {
      await tx
        .update(mhUserDayPlayExpenditure)
        .set({
          price: record.price + price,
          integral: record.integral + integral,
          boxCoin: record.boxCoin + boxCoin,
          gameCoin: record.gameCoin + gameCoin,
          updateTime: now,
        })
        .where(eq(mhUserDayPlayExpenditure.userDayPlayExpenditureId, record.userDayPlayExpenditureId))
    }
  }

  // 赛季流水补：仅当开关开且当前恰好一个进行中赛季
  const isOpenSeason = Number(await getConfigValue('is_open_season', '0'))
  if (isOpenSeason === 1) {
    const seasons = await tx
      .select({ seasonId: mhSeason.seasonId })
      .from(mhSeason)
      .where(and(
        eq(mhSeason.status, STATUS_NORMAL),
        lte(mhSeason.startTime, now),
        gte(mhSeason.endTime, now),
      ))
    if (seasons.length === 1) {
      const seasonId = seasons[0]!.seasonId
      const [cur] = await tx
        .select()
        .from(mhSeasonUserExpenditure)
        .where(and(
          eq(mhSeasonUserExpenditure.seasonId, seasonId),
          eq(mhSeasonUserExpenditure.uid, uid),
        ))
        .limit(1)
      if (cur) {
        await tx
          .update(mhSeasonUserExpenditure)
          .set({
            totalPrice: sql`${mhSeasonUserExpenditure.totalPrice} + ${realPrice}`,
            updateTime: now,
          })
          .where(eq(mhSeasonUserExpenditure.seasonUserExpenditureId, cur.seasonUserExpenditureId))
      } else {
        await tx.insert(mhSeasonUserExpenditure).values({
          seasonId,
          uid,
          totalPrice: realPrice,
          createTime: now,
        })
      }
    }
  }
}

export async function userStatistics(
  tx: Tx,
  order: { uid: number, sourceId: number, integral: number, num: number, price: number },
  groupLevel: Record<number, number>,
) {
  const ymd = getHongKongDateString()
  const now = getHongKongNow()
  const [row] = await tx
    .select()
    .from(mhUserStatistics)
    .where(and(
      eq(mhUserStatistics.uid, order.uid),
      eq(mhUserStatistics.date, ymd),
      eq(mhUserStatistics.boxType, order.sourceId),
    ))
    .limit(1)
  if (!row) {
    await tx.insert(mhUserStatistics).values({
      uid: order.uid,
      date: ymd,
      boxType: order.sourceId,
      orderNum: 1,
      buyNum: order.num,
      amount: order.price,
      integral: order.integral,
      updateTime: now,
    })
  } else {
    await tx
      .update(mhUserStatistics)
      .set({
        orderNum: sql`${mhUserStatistics.orderNum} + 1`,
        buyNum: sql`${mhUserStatistics.buyNum} + ${order.num}`,
        amount: sql`${mhUserStatistics.amount} + ${order.price}`,
        integral: sql`${mhUserStatistics.integral} + ${order.integral}`,
        updateTime: now,
      })
      .where(eq(mhUserStatistics.userStatisticsId, row.userStatisticsId))
  }

  for (const [level, num] of Object.entries(groupLevel)) {
    const lv = Number(level)
    const n = Number(num)
    const [lvRow] = await tx
      .select()
      .from(mhUserStatisticsLevel)
      .where(and(
        eq(mhUserStatisticsLevel.uid, order.uid),
        eq(mhUserStatisticsLevel.date, ymd),
        eq(mhUserStatisticsLevel.boxType, order.sourceId),
        eq(mhUserStatisticsLevel.level, lv),
      ))
      .limit(1)
    if (!lvRow) {
      await tx.insert(mhUserStatisticsLevel).values({
        uid: order.uid, date: ymd, boxType: order.sourceId, level: lv, buyNum: n, updateTime: now,
      })
    } else {
      await tx
        .update(mhUserStatisticsLevel)
        .set({ buyNum: sql`${mhUserStatisticsLevel.buyNum} + ${n}`, updateTime: now })
        .where(eq(mhUserStatisticsLevel.userStatisticsLevelId, lvRow.userStatisticsLevelId))
    }
  }
}

export async function addUserExhibitionLightupRecords(tx: Tx, goodsIds: number[], uid: number) {
  const unique = [...new Set(goodsIds.filter(Boolean))]
  if (unique.length === 0) return
  const now = getHongKongNow()
  const nowMs = now.getTime()
  const exhibitionRows = await tx
    .select({
      exhibitionId: mhExhibition.exhibitionId,
      startDate: mhExhibition.startDate,
      endDate: mhExhibition.endDate,
    })
    .from(mhExhibition)
    .where(eq(mhExhibition.status, STATUS_NORMAL))
  const exhibitions = exhibitionRows.filter((ex) => {
    const startOk = !ex.startDate || new Date(ex.startDate).getTime() <= nowMs
    const endOk = !ex.endDate || new Date(ex.endDate).getTime() >= nowMs
    return startOk && endOk
  })
  if (exhibitions.length === 0) return

  for (const goodsId of unique) {
    for (const ex of exhibitions) {
      const [inEx] = await tx
        .select({ id: mhExhibitionGoods.exhibitionGoodsId })
        .from(mhExhibitionGoods)
        .where(and(
          eq(mhExhibitionGoods.exhibitionId, ex.exhibitionId),
          eq(mhExhibitionGoods.goodsId, goodsId),
          eq(mhExhibitionGoods.status, STATUS_NORMAL),
        ))
        .limit(1)
      if (!inEx) continue
      const [exist] = await tx
        .select({
          id: mhUserExhibitionLightupRecords.userExhibitionRecordsId,
          preLightup: mhUserExhibitionLightupRecords.preLightup,
        })
        .from(mhUserExhibitionLightupRecords)
        .where(and(
          eq(mhUserExhibitionLightupRecords.uid, uid),
          eq(mhUserExhibitionLightupRecords.exhibitionId, ex.exhibitionId),
          eq(mhUserExhibitionLightupRecords.goodsId, goodsId),
        ))
        .limit(1)
      if (!exist) {
        await tx.insert(mhUserExhibitionLightupRecords).values({
          exhibitionId: ex.exhibitionId,
          goodsId,
          uid,
          preLightup: LIGHT_UP_YES,
          createTime: now,
        })
      } else if (exist.preLightup === LIGHT_UP_PRE) {
        await tx
          .update(mhUserExhibitionLightupRecords)
          .set({ preLightup: LIGHT_UP_YES, updateTime: now })
          .where(eq(mhUserExhibitionLightupRecords.userExhibitionRecordsId, exist.id))
      }
    }
  }
}

// 对齐 bcmul(sum, percent, 2)/100：已点亮商品回收价合计 × 百分比
function calcPercentageRewardFen(sumRecoveryFen: number, percent: number): number {
  const sum = Math.trunc(Number(sumRecoveryFen) || 0)
  const p = Math.trunc(Number(percent) || 0)
  if (sum <= 0 || p <= 0) return 0
  return Math.trunc((sum * p) / 100)
}

async function sendWishCoinReward(
  tx: Tx,
  args: {
    uid: number
    wishExhibitionId: number
    wishExhibitionBindId: number
    masterId: number
    now: Date
    coinKind: 3 | 4 | 5 // 3平台币 4积分 5盲盒币
    amount: number
    num: number
    rewardCoinType: number
  },
) {
  const amount = Math.trunc(args.amount)
  if (amount <= 0) return

  const [user] = await tx
    .select({ integral: mhUser.integral, points: mhUser.points, boxCoin: mhUser.boxCoin })
    .from(mhUser)
    .where(eq(mhUser.uid, args.uid))
    .limit(1)
  if (!user) return

  if (args.coinKind === 3) {
    const before = Number(user.integral)
    await tx.update(mhUser).set({ integral: sql`${mhUser.integral} + ${amount}` }).where(eq(mhUser.uid, args.uid))
    await tx.insert(mhIntegralLog).values({
      uid: args.uid, type: TYPE_ADD, before, num: amount, after: before + amount,
      introduce: '心願展館獎勵', sourceId: INTEGRAL_WISH_REWARD, createTime: args.now,
    })
    await setUserProfit(tx, args.uid, amount)
  } else if (args.coinKind === 4) {
    const before = Number(user.points)
    await tx.update(mhUser).set({ points: sql`${mhUser.points} + ${amount}` }).where(eq(mhUser.uid, args.uid))
    await tx.insert(mhPointsLog).values({
      uid: args.uid, type: TYPE_ADD, before, num: amount, after: before + amount,
      introduce: '心願展館獎勵', sourceId: POINTS_WISH_REWARD, createTime: args.now,
    })
  } else {
    const before = Number(user.boxCoin)
    await tx.update(mhUser).set({ boxCoin: sql`${mhUser.boxCoin} + ${amount}` }).where(eq(mhUser.uid, args.uid))
    await tx.insert(mhBoxCoinLog).values({
      uid: args.uid, type: TYPE_ADD, before, num: amount, after: before + amount,
      introduce: '心願展館獎勵', sourceId: BOX_COIN_WISH_REWARD, createTime: args.now,
    })
    await setUserProfit(tx, args.uid, amount)
  }

  await tx.insert(mhUserWishExhibitionRewardReceiveRecords).values({
    uid: args.uid,
    wishExhibitionId: args.wishExhibitionId,
    wishExhibitionBindId: args.wishExhibitionBindId,
    masterId: args.masterId,
    rewardType: args.coinKind,
    rewardValue: String(amount), // 库列 varchar 对齐旧 MySQL
    num: args.num,
    rewardCoinType: args.rewardCoinType,
    createTime: args.now,
  })
}

async function sendWishRewards(
  tx: Tx,
  uid: number,
  wishExhibitionId: number,
  wishExhibitionBindId: number,
  masterId: number,
  now: Date,
  userWishExhibitionRecordsId: number,
) {
  const rewards = await tx
    .select()
    .from(mhWishExhibitionReward)
    .where(and(
      eq(mhWishExhibitionReward.wishExhibitionId, wishExhibitionId),
      eq(mhWishExhibitionReward.status, STATUS_NORMAL),
    ))

  // 百分比奖励用：对齐 getLightupGoodsIds（status=已点亮且 create_time>=当日 00:00）
  const todayStart = new Date(`${getHongKongDateString()}T00:00:00+08:00`)
  const lightupRows = await tx
    .select({ goodsId: mhUserWishExhibitionSelectGoodsRecords.goodsId })
    .from(mhUserWishExhibitionSelectGoodsRecords)
    .where(and(
      eq(mhUserWishExhibitionSelectGoodsRecords.userWishExhibitionRecordsId, userWishExhibitionRecordsId),
      eq(mhUserWishExhibitionSelectGoodsRecords.status, LIGHT_UP_YES),
      gte(mhUserWishExhibitionSelectGoodsRecords.createTime, todayStart),
    ))
  const lightupGoodsIds = [...new Set(lightupRows.map(r => Number(r.goodsId)).filter(Boolean))]

  for (const reward of rewards) {
    const rewardType = Number(reward.rewardType)
    const rewardValue = Number(reward.rewardValue)
    const num = Math.max(0, Number(reward.num))
    const rewardCoinType = Number(reward.rewardCoinType)
    if (rewardType !== REWARD_TYPE_PERCENTAGE && num <= 0) continue

    if (rewardType === 1) { // 商品
      const [goods] = await tx.select().from(mhGoods).where(eq(mhGoods.goodsId, rewardValue)).limit(1)
      if (!goods) continue
      const customData: Array<{ primary_key_id: number }> = []
      for (let i = 0; i < num; i++) {
        const [bag] = await tx.insert(mhPrizeBag).values({
          uid,
          goodsId: goods.goodsId,
          price: goods.price,
          costPrice: goods.costPrice,
          recoveryPrice: goods.recoveryPrice,
          sourceId: SOURCE_WISH_EXHIBITION,
          actionStatus: goods.goodsType === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
          customData: JSON.stringify({ wish_exhibition_id: wishExhibitionId }),
          createTime: now,
        }).returning({ id: mhPrizeBag.prizeBagId })
        if (bag) customData.push({ primary_key_id: bag.id })
      }
      await tx.insert(mhUserWishExhibitionRewardReceiveRecords).values({
        uid, wishExhibitionId, wishExhibitionBindId, masterId,
        rewardType, rewardValue: String(rewardValue), num, rewardCoinType,
        customData: JSON.stringify(customData), createTime: now,
      })
      await setUserProfit(tx, uid, Number(goods.costPrice) * num)
    } else if (rewardType === 2) { // 券
      const [coupon] = await tx.select().from(mhCoupon).where(eq(mhCoupon.couponId, rewardValue)).limit(1)
      if (!coupon) continue
      let expireTime = 0
      if (coupon.expireType === 1) {
        const today = getHongKongDateString()
        const yesterdayEnd = Date.parse(`${today}T00:00:00+08:00`) - 1000
        expireTime = Math.floor(yesterdayEnd / 1000) + coupon.expireDay * 86400
      }
      for (let i = 0; i < num; i++) {
        const [uc] = await tx.insert(mhUserCoupons).values({
          uid, couponId: coupon.couponId, expireTime, sourceId: COUPON_SOURCE_WISH, status: 0, createTime: now,
        }).returning({ id: mhUserCoupons.userCouponId })
        if (uc) {
          await tx.insert(mhUserCouponsSourceRecord).values({
            userCouponId: uc.id, sendUid: 0, receiveUid: uid, couponId: coupon.couponId,
            sourceId: COUPON_SOURCE_WISH, introduce: `心愿展馆ID：${wishExhibitionId}`, createTime: now,
          })
        }
      }
      await tx.insert(mhUserWishExhibitionRewardReceiveRecords).values({
        uid, wishExhibitionId, wishExhibitionBindId, masterId,
        rewardType, rewardValue: String(rewardValue), num, createTime: now,
      })
    } else if (rewardType === 3 || rewardType === 4 || rewardType === 5) {
      // 旧版币类奖励按 reward_value 发放一次（不乘 num）
      await sendWishCoinReward(tx, {
        uid, wishExhibitionId, wishExhibitionBindId, masterId, now,
        coinKind: rewardType as 3 | 4 | 5,
        amount: rewardValue,
        num,
        rewardCoinType,
      })
    } else if (rewardType === REWARD_TYPE_PERCENTAGE && lightupGoodsIds.length > 0) {
      const goodsList = await tx
        .select({ recoveryPrice: mhGoods.recoveryPrice })
        .from(mhGoods)
        .where(inArray(mhGoods.goodsId, lightupGoodsIds))
      const sumRecovery = goodsList.reduce((s, g) => s + Number(g.recoveryPrice ?? 0), 0)
      const amount = calcPercentageRewardFen(sumRecovery, rewardValue)
      if (amount <= 0) continue
      const coinKind: 3 | 4 | 5 = rewardCoinType === REWARD_COIN_POINTS
        ? 4
        : rewardCoinType === REWARD_COIN_BOX
          ? 5
          : 3
      await sendWishCoinReward(tx, {
        uid, wishExhibitionId, wishExhibitionBindId, masterId, now,
        coinKind,
        amount,
        num: Number(reward.num) || 1,
        rewardCoinType,
      })
    }
  }
}

// 对齐 WishExhibitionService::addUserWishExhibitionLightupRecords（含百分比奖励）
export async function addUserWishExhibitionLightupRecords(
  tx: Tx,
  prizeGoodsList: Array<{ goods_id: number, goods_type: number, level: number }>,
  uid: number,
  masterId: number,
  sourceId: number,
) {
  if (!prizeGoodsList.length || sourceId !== SOURCE_LIMITED) return
  const now = getHongKongNow()
  const today = getHongKongDateString()
  const dayStart = `${today}T00:00:00+08:00`
  const dayEnd = `${today}T23:59:59+08:00`

  const selectList = await tx
    .select({
      userWishExhibitionRecordsId: mhUserWishExhibitionRecords.userWishExhibitionRecordsId,
      wishExhibitionId: mhUserWishExhibitionRecords.wishExhibitionId,
      wishExhibitionBindId: mhUserWishExhibitionRecords.wishExhibitionBindId,
      userSelectGoodsRecordsId: mhUserWishExhibitionSelectGoodsRecords.userSelectGoodsRecordsId,
      goodsId: mhUserWishExhibitionSelectGoodsRecords.goodsId,
    })
    .from(mhUserWishExhibitionRecords)
    .innerJoin(
      mhUserWishExhibitionSelectGoodsRecords,
      eq(mhUserWishExhibitionSelectGoodsRecords.userWishExhibitionRecordsId, mhUserWishExhibitionRecords.userWishExhibitionRecordsId),
    )
    .innerJoin(mhWishExhibition, eq(mhWishExhibition.wishExhibitionId, mhUserWishExhibitionRecords.wishExhibitionId))
    .where(and(
      eq(mhUserWishExhibitionRecords.uid, uid),
      eq(mhUserWishExhibitionRecords.masterId, masterId),
      eq(mhUserWishExhibitionRecords.playType, sourceId),
      eq(mhUserWishExhibitionRecords.status, WISH_IS_ING),
      eq(mhUserWishExhibitionSelectGoodsRecords.status, LIGHT_UP_NO),
      eq(mhWishExhibition.status, STATUS_NORMAL),
      gte(mhUserWishExhibitionRecords.createTime, new Date(dayStart)),
      lte(mhUserWishExhibitionRecords.createTime, new Date(dayEnd)),
    ))

  if (selectList.length === 0) return
  const prizeById = new Map(prizeGoodsList.map(p => [p.goods_id, p]))

  for (const sel of selectList) {
    if (!prizeById.has(Number(sel.goodsId))) continue
    await tx
      .update(mhUserWishExhibitionSelectGoodsRecords)
      .set({ status: LIGHT_UP_YES, updateTime: now })
      .where(eq(mhUserWishExhibitionSelectGoodsRecords.userSelectGoodsRecordsId, sel.userSelectGoodsRecordsId))

    // 对齐 getNotLightupNum：未点亮且 create_time>=当日 00:00
    const selectDayStart = new Date(`${today}T00:00:00+08:00`)
    const [left] = await tx
      .select({ c: sql<number>`count(*)`.mapWith(Number) })
      .from(mhUserWishExhibitionSelectGoodsRecords)
      .where(and(
        eq(mhUserWishExhibitionSelectGoodsRecords.userWishExhibitionRecordsId, sel.userWishExhibitionRecordsId),
        inArray(mhUserWishExhibitionSelectGoodsRecords.status, [LIGHT_UP_PRE, LIGHT_UP_NO]),
        gte(mhUserWishExhibitionSelectGoodsRecords.createTime, selectDayStart),
      ))
    if (Number(left?.c ?? 0) > 0) continue

    await sendWishRewards(
      tx,
      uid,
      Number(sel.wishExhibitionId),
      Number(sel.wishExhibitionBindId),
      masterId,
      now,
      Number(sel.userWishExhibitionRecordsId),
    )
    await tx
      .update(mhUserWishExhibitionRecords)
      .set({ status: WISH_IS_FINISH, updateTime: now })
      .where(eq(mhUserWishExhibitionRecords.userWishExhibitionRecordsId, sel.userWishExhibitionRecordsId))
  }
}

export async function publishLimitedNotifySideEffects(args: {
  uid: number
  orderId: number
  userCouponId: number
  userIdentity: number
  drawPrice: number
}) {
  const redis = getRedis()
  const channel = buildRedisKey('asyncHelper')
  if (Number(args.userIdentity) === 0) {
    if (args.userCouponId > 0) {
      await redis.publish(channel, JSON.stringify({
        route: 'Asyn\\AlarmAysn',
        params: { action: 'coupon', masterId: args.uid },
      }))
    }
    await redis.publish(channel, JSON.stringify({
      route: 'Asyn\\AlarmAysn',
      params: { action: 'loss', masterId: args.orderId },
    }))
  }
  await redis.publish(channel, JSON.stringify({
    route: 'Asyn\\BadgeAsyn',
    params: { action: 'badge', postData: { order_id: args.orderId, draw_price: args.drawPrice } },
  }))
}
