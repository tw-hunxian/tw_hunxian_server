import 'server-only'
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhBoundlessPrize,
  mhBoxCoinLog,
  mhCasing,
  mhCasingBoxPrize,
  mhCasingPrize,
  mhCoupon,
  mhDiy,
  mhExhibition,
  mhExhibitionGoods,
  mhExhibitionReward,
  mhGoods,
  mhGoodsBoxPrize,
  mhIntegralLog,
  mhKing,
  mhKingPrize,
  mhLimited,
  mhLimitedBox,
  mhLimitedPrize,
  mhPointsLog,
  mhPrizeBag,
  mhStages,
  mhStagesBarrierPrize,
  mhTouch,
  mhTouchPrize,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
  mhUserExhibitionLightupRecords,
  mhUserExhibitionRewardReceiveRecords,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { bcMulDiv10, fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { setUserProfit } from '@/lib/client/limited-side-effects'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import {
  dbTimestampGte,
  dbTimestampLte,
  getHongKongDateString,
  getHongKongNow,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'

export class ExhibitionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ExhibitionError'
  }
}

const STATUS_NORMAL = 0
const LIGHT_UP_YES = 0 // 已点亮
const REWARD_TYPE_GOODS = 1
const REWARD_TYPE_COUPONS = 2
const REWARD_TYPE_INTEGRAL = 3
const REWARD_TYPE_POINTS = 4
const REWARD_TYPE_BOX_COIN = 5
const SOURCE_EXHIBITION = 21 // PrizeBag::SOURCE_EXHIBITION
const COUPON_SRC_EXHIBITION = 13 // UserCoupons::SOURCE_ID_EXHIBITION
const POINTS_SRC_EXHIBITION = 22 // PointsLog::EXHIBITION_REWARD
const INTEGRAL_SRC_EXHIBITION = 26 // IntegralLog::EXHIBITION_REWARD
const BOX_COIN_SRC_EXHIBITION = 19 // BoxCoinLog::EXHIBITION_REWARD
const TYPE_ADD = 1
const GOODS_TYPE_BOX = 4
const ACTION_GOODSBOX = 7
const ACTION_NORMAL = 0
const EXPIRE_TYPE_DAY = 1
const IS_RELEASE_SHOW = 1
const USE_AREA_BOUNDLESS = 3
const USE_AREA_LIMITED = 4
const USE_AREA_STAGES = 6
const USE_AREA_CASING = 7
const USE_AREA_KING = 10
const USE_AREA_TOUCH = 11
const CASING_ATTR_GOODS = 1

function formatHongKongTime(date: Date | null | undefined): string {
  if (!date) return ''
  return toHongKongTimestamp(date).replace('T', ' ').slice(0, 19) // YYYY-MM-DD HH:mm:ss
}

function isExhibitionActive(startDate: Date | null, endDate: Date | null, now: Date): boolean {
  if (!startDate || !endDate) return false
  return startDate.getTime() <= now.getTime() && endDate.getTime() >= now.getTime()
}

async function withUserLock<T>(uid: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (!locked) throw new ExhibitionError('操作過於頻繁,請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
}

async function getExhibitionLightupRate(uid: number, exhibitionId: number) {
  const goodsRows = await db
    .select({ goodsId: mhExhibitionGoods.goodsId })
    .from(mhExhibitionGoods)
    .where(and(
      eq(mhExhibitionGoods.exhibitionId, exhibitionId),
      eq(mhExhibitionGoods.status, STATUS_NORMAL),
    ))
  const goodsIds = [...new Set(goodsRows.map(r => r.goodsId))]
  const total = goodsRows.length
  if (!goodsIds.length) return { total: 0, lightup_num: 0 }

  const [row] = await db
    .select({
      lightupNum: sql<number>`count(distinct ${mhUserExhibitionLightupRecords.goodsId})::int`,
    })
    .from(mhUserExhibitionLightupRecords)
    .where(and(
      eq(mhUserExhibitionLightupRecords.uid, uid),
      eq(mhUserExhibitionLightupRecords.exhibitionId, exhibitionId),
      eq(mhUserExhibitionLightupRecords.preLightup, LIGHT_UP_YES),
      inArray(mhUserExhibitionLightupRecords.goodsId, goodsIds),
    ))
  return { total, lightup_num: Number(row?.lightupNum ?? 0) }
}

async function getRewardReceiveStatus(exhibitionId: number, uid: number): Promise<number> {
  const [received] = await db
    .select({ id: mhUserExhibitionRewardReceiveRecords.userExhibitionRewardId })
    .from(mhUserExhibitionRewardReceiveRecords)
    .where(and(
      eq(mhUserExhibitionRewardReceiveRecords.uid, uid),
      eq(mhUserExhibitionRewardReceiveRecords.exhibitionId, exhibitionId),
    ))
    .limit(1)
  if (received) return 2 // 已领取

  const goodsRows = await db
    .select({ goodsId: mhExhibitionGoods.goodsId })
    .from(mhExhibitionGoods)
    .where(and(
      eq(mhExhibitionGoods.exhibitionId, exhibitionId),
      eq(mhExhibitionGoods.status, STATUS_NORMAL),
    ))
  const goodsIds = [...new Set(goodsRows.map(r => r.goodsId))]
  if (!goodsIds.length) return 0

  const [row] = await db
    .select({
      lightupNum: sql<number>`count(distinct ${mhUserExhibitionLightupRecords.goodsId})::int`,
    })
    .from(mhUserExhibitionLightupRecords)
    .where(and(
      eq(mhUserExhibitionLightupRecords.uid, uid),
      eq(mhUserExhibitionLightupRecords.exhibitionId, exhibitionId),
      eq(mhUserExhibitionLightupRecords.preLightup, LIGHT_UP_YES),
      inArray(mhUserExhibitionLightupRecords.goodsId, goodsIds),
    ))
  // 点亮数达到展馆商品种数才可领
  if (Number(row?.lightupNum ?? 0) >= goodsIds.length) return 1
  return 0
}

async function rewardHandle(rewardList: Array<{
  rewardType: number
  rewardValue: number
  num: number
}>) {
  const domain = await getSourceDomainName()
  const result: Array<Record<string, unknown>> = []
  for (const val of rewardList) {
    const item: Record<string, unknown> = {
      reward_type: val.rewardType,
      reward_value: val.rewardValue,
      num: val.num,
    }
    if (
      val.rewardType === REWARD_TYPE_INTEGRAL
      || val.rewardType === REWARD_TYPE_POINTS
      || val.rewardType === REWARD_TYPE_BOX_COIN
    ) {
      item.reward_value = fenToYuan(val.rewardValue)
    }
    else if (val.rewardType === REWARD_TYPE_GOODS) {
      const [goods] = await db
        .select({
          name: mhGoods.name,
          coverPic: mhGoods.coverPic,
          price: mhGoods.price,
          costPrice: mhGoods.costPrice,
          recoveryPrice: mhGoods.recoveryPrice,
          goodsType: mhGoods.goodsType,
        })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, val.rewardValue))
        .limit(1)
      if (goods) {
        item.name = goods.name
        item.cover_pic = getFullPath(goods.coverPic || '', domain)
        item.price = fenToYuan(Number(goods.price))
        item.cost_price = fenToYuan(Number(goods.costPrice))
        item.recovery_price = fenToYuan(Number(goods.recoveryPrice))
        item.goods_type = goods.goodsType
      }
    }
    else if (val.rewardType === REWARD_TYPE_COUPONS) {
      const [coupon] = await db
        .select({
          name: mhCoupon.name,
          attrType: mhCoupon.attrType,
          attrValue: mhCoupon.attrValue,
          minPrice: mhCoupon.minPrice,
          expireType: mhCoupon.expireType,
          expireDay: mhCoupon.expireDay,
        })
        .from(mhCoupon)
        .where(eq(mhCoupon.couponId, val.rewardValue))
        .limit(1)
      if (coupon) {
        item.name = coupon.name
        item.attr_type = coupon.attrType
        item.attr_value = coupon.attrType === 1 ? fenToYuan(coupon.attrValue) : coupon.attrValue
        item.min_price = fenToYuan(coupon.minPrice)
        item.expire_type = coupon.expireType
        item.expire_day = coupon.expireDay
      }
    }
    result.push(item)
  }
  return result
}

async function getRewardList(exhibitionId: number) {
  return db
    .select({
      rewardType: mhExhibitionReward.rewardType,
      rewardValue: mhExhibitionReward.rewardValue,
      num: mhExhibitionReward.num,
    })
    .from(mhExhibitionReward)
    .where(and(
      eq(mhExhibitionReward.exhibitionId, exhibitionId),
      eq(mhExhibitionReward.status, STATUS_NORMAL),
    ))
}

export async function getExhibitionCategory(uid: number, isAll: number) {
  const now = getHongKongNow()
  const conditions = [eq(mhExhibition.status, STATUS_NORMAL)]
  if (!isAll) {
    conditions.push(dbTimestampLte(mhExhibition.startDate, now))
    conditions.push(dbTimestampGte(mhExhibition.endDate, now))
  }

  const list = await db
    .select({
      exhibitionId: mhExhibition.exhibitionId,
      name: mhExhibition.name,
      img: mhExhibition.img,
    })
    .from(mhExhibition)
    .where(and(...conditions))
    .orderBy(desc(mhExhibition.weigh), desc(mhExhibition.exhibitionId))

  const domain = await getSourceDomainName()
  const result: Array<Record<string, unknown>> = []
  for (const exhibition of list) {
    const rate = await getExhibitionLightupRate(uid, exhibition.exhibitionId)
    result.push({
      exhibition_id: exhibition.exhibitionId,
      name: exhibition.name,
      img: getFullPath(exhibition.img || '', domain),
      total: rate.total,
      lightup_num: rate.lightup_num,
    })
  }
  return result
}

export async function getExhibitionGoods(
  uid: number,
  exhibitionId: number,
  page: number,
  pageSize: number,
) {
  const [exhibition] = await db
    .select({
      name: mhExhibition.name,
      startDate: mhExhibition.startDate,
      endDate: mhExhibition.endDate,
    })
    .from(mhExhibition)
    .where(and(
      eq(mhExhibition.exhibitionId, exhibitionId),
      eq(mhExhibition.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!exhibition) throw new ExhibitionError('展館數據不存在')

  const now = getHongKongNow()
  const isReceive = isExhibitionActive(exhibition.startDate, exhibition.endDate, now)
    ? await getRewardReceiveStatus(exhibitionId, uid)
    : 0
  const rate = await getExhibitionLightupRate(uid, exhibitionId)

  const whereGoods = and(
    eq(mhExhibitionGoods.exhibitionId, exhibitionId),
    eq(mhExhibitionGoods.status, STATUS_NORMAL),
  )
  const [totalRow] = await db
    .select({ total: count() })
    .from(mhExhibitionGoods)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhExhibitionGoods.goodsId))
    .where(whereGoods)
  const total = Number(totalRow?.total ?? 0)

  const goodsRows = await db
    .select({
      goodsId: mhGoods.goodsId,
      name: mhGoods.name,
      coverPic: mhGoods.coverPic,
      exhibitionGoodsId: mhExhibitionGoods.exhibitionGoodsId,
    })
    .from(mhExhibitionGoods)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhExhibitionGoods.goodsId))
    .where(whereGoods)
    .orderBy(desc(mhExhibitionGoods.exhibitionGoodsId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  const domain = await getSourceDomainName()
  const list: Array<Record<string, unknown>> = []
  for (const goods of goodsRows) {
    const [lit] = await db
      .select({ id: mhUserExhibitionLightupRecords.userExhibitionRecordsId })
      .from(mhUserExhibitionLightupRecords)
      .where(and(
        eq(mhUserExhibitionLightupRecords.uid, uid),
        eq(mhUserExhibitionLightupRecords.exhibitionId, exhibitionId),
        eq(mhUserExhibitionLightupRecords.goodsId, goods.goodsId),
        eq(mhUserExhibitionLightupRecords.preLightup, LIGHT_UP_YES),
      ))
      .limit(1)
    list.push({
      goods_id: goods.goodsId,
      name: goods.name,
      cover_pic: getFullPath(goods.coverPic || '', domain),
      is_lightup: lit ? 1 : 0,
    })
  }

  const rewardList = await getRewardList(exhibitionId)
  return {
    exhibition: {
      name: exhibition.name,
      start_date: formatHongKongTime(exhibition.startDate),
      end_date: formatHongKongTime(exhibition.endDate),
      is_receive: isReceive,
      total: rate.total,
      lightup_num: rate.lightup_num,
    },
    goods_list: { total, list },
    reward_list: await rewardHandle(rewardList),
  }
}

export async function getExhibitionReward(uid: number, exhibitionId: number) {
  const [exhibition] = await db
    .select({
      startDate: mhExhibition.startDate,
      endDate: mhExhibition.endDate,
    })
    .from(mhExhibition)
    .where(and(
      eq(mhExhibition.exhibitionId, exhibitionId),
      eq(mhExhibition.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!exhibition) throw new ExhibitionError('展館數據不存在')

  const now = getHongKongNow()
  const isReceive = isExhibitionActive(exhibition.startDate, exhibition.endDate, now)
    ? await getRewardReceiveStatus(exhibitionId, uid)
    : 0
  const rewardList = await getRewardList(exhibitionId)
  return {
    is_receive: isReceive,
    reward_list: await rewardHandle(rewardList),
  }
}

export async function receiveReward(uid: number, exhibitionId: number) {
  const [exhibition] = await db
    .select({
      startDate: mhExhibition.startDate,
      endDate: mhExhibition.endDate,
    })
    .from(mhExhibition)
    .where(and(
      eq(mhExhibition.exhibitionId, exhibitionId),
      eq(mhExhibition.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!exhibition) throw new ExhibitionError('展館數據不存在')

  const now = getHongKongNow()
  if (!isExhibitionActive(exhibition.startDate, exhibition.endDate, now)) {
    throw new ExhibitionError('展館活動未開始')
  }

  const rewardList = await getRewardList(exhibitionId)
  if (!rewardList.length) throw new ExhibitionError('未找到可領取的獎勵')

  return withUserLock(uid, async () => {
    const receiveStatus = await getRewardReceiveStatus(exhibitionId, uid)
    if (receiveStatus !== 1) throw new ExhibitionError('獎勵不可領取')

    const [user] = await db
      .select({
        uid: mhUser.uid,
        integral: mhUser.integral,
        points: mhUser.points,
        boxCoin: mhUser.boxCoin,
      })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user) throw new ExhibitionError('用戶不存在')

    const today = getHongKongDateString()
    let integralCursor = Number(user.integral)
    let pointsCursor = Number(user.points)
    let boxCoinCursor = Number(user.boxCoin)

    await db.transaction(async (tx) => {
      for (const val of rewardList) {
        if (val.rewardType === REWARD_TYPE_GOODS) {
          const [goods] = await tx
            .select({
              goodsId: mhGoods.goodsId,
              price: mhGoods.price,
              costPrice: mhGoods.costPrice,
              recoveryPrice: mhGoods.recoveryPrice,
              goodsType: mhGoods.goodsType,
            })
            .from(mhGoods)
            .where(eq(mhGoods.goodsId, val.rewardValue))
            .limit(1)
          if (!goods) throw new ExhibitionError('商品不存在')

          const customData: Array<{ primary_key_id: number }> = []
          let totalCostPrice = 0
          for (let i = 0; i < val.num; i++) {
            const [bag] = await tx.insert(mhPrizeBag).values({
              uid,
              goodsId: goods.goodsId,
              price: Number(goods.price),
              costPrice: Number(goods.costPrice),
              recoveryPrice: Number(goods.recoveryPrice),
              sourceId: SOURCE_EXHIBITION,
              actionStatus: goods.goodsType === GOODS_TYPE_BOX ? ACTION_GOODSBOX : ACTION_NORMAL,
              customData: JSON.stringify({ exhibition_id: exhibitionId }),
              createTime: now,
            }).returning({ id: mhPrizeBag.prizeBagId })
            if (!bag) throw new ExhibitionError('系統繁忙,請稍後重試')
            customData.push({ primary_key_id: bag.id })
            totalCostPrice += Number(goods.costPrice)
          }
          await tx.insert(mhUserExhibitionRewardReceiveRecords).values({
            uid,
            exhibitionId,
            rewardType: REWARD_TYPE_GOODS,
            rewardValue: val.rewardValue,
            num: val.num,
            customData: JSON.stringify(customData),
            createTime: now,
          })
          await setUserProfit(tx, uid, totalCostPrice)
        }
        else if (val.rewardType === REWARD_TYPE_COUPONS) {
          const [coupon] = await tx
            .select()
            .from(mhCoupon)
            .where(eq(mhCoupon.couponId, val.rewardValue))
            .limit(1)
          if (!coupon) throw new ExhibitionError('優惠券不存在')
          let expireTime = 0
          if (coupon.expireType === EXPIRE_TYPE_DAY) {
            const yesterdayEnd = Date.parse(`${today}T00:00:00+08:00`) - 1000
            expireTime = Math.floor(yesterdayEnd / 1000) + coupon.expireDay * 86400
          }
          for (let i = 0; i < val.num; i++) {
            const [uc] = await tx.insert(mhUserCoupons).values({
              uid,
              couponId: coupon.couponId,
              expireTime,
              sourceId: COUPON_SRC_EXHIBITION,
              status: 0,
              createTime: now,
            }).returning({ id: mhUserCoupons.userCouponId })
            if (!uc) throw new ExhibitionError('優惠券發放失敗')
            await tx.insert(mhUserCouponsSourceRecord).values({
              userCouponId: uc.id,
              sendUid: 0,
              receiveUid: uid,
              couponId: coupon.couponId,
              sourceId: COUPON_SRC_EXHIBITION,
              introduce: `展馆ID：${exhibitionId}`,
              createTime: now,
            })
          }
          await tx.insert(mhUserExhibitionRewardReceiveRecords).values({
            uid,
            exhibitionId,
            rewardType: REWARD_TYPE_COUPONS,
            rewardValue: val.rewardValue,
            num: val.num,
            createTime: now,
          })
        }
        else if (val.rewardType === REWARD_TYPE_INTEGRAL) {
          const before = integralCursor
          const updated = await tx
            .update(mhUser)
            .set({ integral: sql`${mhUser.integral} + ${val.rewardValue}` })
            .where(and(eq(mhUser.uid, uid), eq(mhUser.integral, before)))
            .returning({ uid: mhUser.uid })
          if (!updated.length) throw new ExhibitionError('系統繁忙,請稍後重試')
          await tx.insert(mhIntegralLog).values({
            uid,
            type: TYPE_ADD,
            before,
            num: val.rewardValue,
            after: before + val.rewardValue,
            introduce: '展館獎勵',
            sourceId: INTEGRAL_SRC_EXHIBITION,
            createTime: now,
          })
          await tx.insert(mhUserExhibitionRewardReceiveRecords).values({
            uid,
            exhibitionId,
            rewardType: REWARD_TYPE_INTEGRAL,
            rewardValue: val.rewardValue,
            num: 1,
            createTime: now,
          })
          await setUserProfit(tx, uid, val.rewardValue)
          integralCursor += val.rewardValue
        }
        else if (val.rewardType === REWARD_TYPE_POINTS) {
          const before = pointsCursor
          const updated = await tx
            .update(mhUser)
            .set({ points: sql`${mhUser.points} + ${val.rewardValue}` })
            .where(and(eq(mhUser.uid, uid), eq(mhUser.points, before)))
            .returning({ uid: mhUser.uid })
          if (!updated.length) throw new ExhibitionError('積分發放失敗')
          await tx.insert(mhPointsLog).values({
            uid,
            type: TYPE_ADD,
            before,
            num: val.rewardValue,
            after: before + val.rewardValue,
            introduce: '展館獎勵',
            sourceId: POINTS_SRC_EXHIBITION,
            createTime: now,
          })
          await tx.insert(mhUserExhibitionRewardReceiveRecords).values({
            uid,
            exhibitionId,
            rewardType: REWARD_TYPE_POINTS,
            rewardValue: val.rewardValue,
            num: 1,
            createTime: now,
          })
          pointsCursor += val.rewardValue
        }
        else if (val.rewardType === REWARD_TYPE_BOX_COIN) {
          const before = boxCoinCursor
          const updated = await tx
            .update(mhUser)
            .set({ boxCoin: sql`${mhUser.boxCoin} + ${val.rewardValue}` })
            .where(and(eq(mhUser.uid, uid), eq(mhUser.boxCoin, before)))
            .returning({ uid: mhUser.uid })
          if (!updated.length) throw new ExhibitionError('盲盒幣發放失敗')
          await tx.insert(mhBoxCoinLog).values({
            uid,
            type: TYPE_ADD,
            before,
            num: val.rewardValue,
            after: before + val.rewardValue,
            introduce: '展館獎勵',
            sourceId: BOX_COIN_SRC_EXHIBITION,
            createTime: now,
          })
          await tx.insert(mhUserExhibitionRewardReceiveRecords).values({
            uid,
            exhibitionId,
            rewardType: REWARD_TYPE_BOX_COIN,
            rewardValue: val.rewardValue,
            num: 1,
            createTime: now,
          })
          await setUserProfit(tx, uid, val.rewardValue)
          boxCoinCursor += val.rewardValue
        }
      }
    })
    return null
  })
}

function vipLevelConds(vipCol: unknown, notNewVisible: number, vipLevel: number) {
  // 对齐旧 PHP：!notNewVisible && vip>0 时要求 0<vip_level<=user；否则 vip_level<=user
  if (!notNewVisible && vipLevel > 0) {
    return and(sql`${vipCol} > 0`, sql`${vipCol} <= ${vipLevel}`)
  }
  return sql`${vipCol} <= ${vipLevel}`
}

function parseSpecialGoodsId(jsonText: string | null | undefined): number | null {
  if (!jsonText) return null
  try {
    const data = JSON.parse(jsonText) as { goods_id?: number }
    return typeof data?.goods_id === 'number' ? data.goods_id : null
  }
  catch {
    return null
  }
}

function parseGlobalGoodsIds(jsonText: string | null | undefined): number[] {
  if (!jsonText) return []
  try {
    const data = JSON.parse(jsonText) as Array<{ goods_id?: number }>
    if (!Array.isArray(data)) return []
    return data.map(x => x.goods_id).filter((id): id is number => typeof id === 'number')
  }
  catch {
    return []
  }
}

async function getLimitedIdsContainingGoods(goodsIds: number[]): Promise<number[]> {
  // 普通奖池
  const prizeRows = await db
    .select({ limitedId: mhLimitedPrize.limitedId })
    .from(mhLimitedPrize)
    .where(inArray(mhLimitedPrize.goodsId, goodsIds))
  const ids = new Set(prizeRows.map(r => r.limitedId))

  // 首/末/压箱/全局 JSON 特殊赏（对齐 LimitedModel::getLimitedIdsByGoodsIds）
  const boxRows = await db
    .select({
      limitedId: mhLimitedBox.limitedId,
      firstData: mhLimitedBox.firstData,
      lastData: mhLimitedBox.lastData,
      pressureData: mhLimitedBox.pressureData,
      globalData: mhLimitedBox.globalData,
    })
    .from(mhLimitedBox)
  const goodsSet = new Set(goodsIds)
  for (const box of boxRows) {
    const specials = [
      parseSpecialGoodsId(box.firstData),
      parseSpecialGoodsId(box.lastData),
      parseSpecialGoodsId(box.pressureData),
      ...parseGlobalGoodsIds(box.globalData),
    ]
    if (specials.some(id => id != null && goodsSet.has(id))) {
      ids.add(box.limitedId)
    }
  }
  return [...ids]
}

export async function getExhibitionGoodsPlay(uid: number, goodsId: number) {
  const [goods] = await db
    .select({ goodsId: mhGoods.goodsId })
    .from(mhGoods)
    .where(and(eq(mhGoods.goodsId, goodsId), eq(mhGoods.status, STATUS_NORMAL)))
    .limit(1)
  if (!goods) throw new ExhibitionError('商品未找到')

  const [user] = await db
    .select({ vipLevel: mhUser.vipLevel })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  const vipLevel = user?.vipLevel ?? 0
  const notNewVisible = Number(await getConfigValue('not_new_visible_box', '1'))

  const boxRows = await db
    .select({ goodsBoxId: mhGoodsBoxPrize.goodsBoxId })
    .from(mhGoodsBoxPrize)
    .where(and(
      eq(mhGoodsBoxPrize.goodsId, goodsId),
      eq(mhGoodsBoxPrize.status, STATUS_NORMAL),
    ))
  const goodsIds = [...new Set([...boxRows.map(r => r.goodsBoxId), goodsId])]

  const playCategory: Array<{ source_id: number, name: string }> = []

  // 无限赏：奖池 + 盒子上架 + VIP
  {
    const [row] = await db
      .select({ id: mhBoundless.boundlessId })
      .from(mhBoundlessPrize)
      .innerJoin(mhBoundless, eq(mhBoundless.boundlessId, mhBoundlessPrize.boundlessId))
      .where(and(
        inArray(mhBoundlessPrize.goodsId, goodsIds),
        eq(mhBoundlessPrize.status, STATUS_NORMAL),
        eq(mhBoundless.status, STATUS_NORMAL),
        eq(mhBoundless.isRelease, IS_RELEASE_SHOW),
        vipLevelConds(mhBoundless.vipLevel, notNewVisible, vipLevel),
      ))
      .limit(1)
    if (row) {
      playCategory.push({
        source_id: USE_AREA_BOUNDLESS,
        name: (await getConfigValue('platform_boundless', '')) || '無限賞',
      })
    }
  }

  // 一番赏：普通奖池或 JSON 特殊赏
  {
    const limitedIds = await getLimitedIdsContainingGoods(goodsIds)
    if (limitedIds.length) {
      const [row] = await db
        .select({ id: mhLimited.limitedId })
        .from(mhLimited)
        .where(and(
          inArray(mhLimited.limitedId, limitedIds),
          eq(mhLimited.status, STATUS_NORMAL),
          eq(mhLimited.isRelease, IS_RELEASE_SHOW),
          vipLevelConds(mhLimited.vipLevel, notNewVisible, vipLevel),
        ))
        .limit(1)
      if (row) {
        playCategory.push({
          source_id: USE_AREA_LIMITED,
          name: (await getConfigValue('platform_limited', '')) || '一番賞',
        })
      }
    }
  }

  {
    const [row] = await db
      .select({ id: mhStages.stagesId })
      .from(mhStagesBarrierPrize)
      .innerJoin(mhStages, eq(mhStages.stagesId, mhStagesBarrierPrize.stagesId))
      .where(and(
        inArray(mhStagesBarrierPrize.goodsId, goodsIds),
        eq(mhStagesBarrierPrize.status, STATUS_NORMAL),
        eq(mhStages.status, STATUS_NORMAL),
        eq(mhStages.isRelease, IS_RELEASE_SHOW),
        vipLevelConds(mhStages.vipLevel, notNewVisible, vipLevel),
      ))
      .limit(1)
    if (row) {
      playCategory.push({
        source_id: USE_AREA_STAGES,
        name: (await getConfigValue('platform_stages', '')) || '闖關賞',
      })
    }
  }

  {
    const [direct] = await db
      .select({ id: mhCasing.casingId })
      .from(mhCasingPrize)
      .innerJoin(mhCasing, eq(mhCasing.casingId, mhCasingPrize.casingId))
      .where(and(
        eq(mhCasingPrize.attrType, CASING_ATTR_GOODS),
        inArray(mhCasingPrize.attrValue, goodsIds),
        eq(mhCasingPrize.status, STATUS_NORMAL),
        eq(mhCasing.status, STATUS_NORMAL),
        eq(mhCasing.isRelease, IS_RELEASE_SHOW),
        vipLevelConds(mhCasing.vipLevel, notNewVisible, vipLevel),
      ))
      .limit(1)
    const [box] = direct
      ? [direct]
      : await db
        .select({ id: mhCasing.casingId })
        .from(mhCasingBoxPrize)
        .innerJoin(mhCasing, eq(mhCasing.casingId, mhCasingBoxPrize.casingId))
        .where(and(
          inArray(mhCasingBoxPrize.goodsId, goodsIds),
          eq(mhCasingBoxPrize.status, STATUS_NORMAL),
          eq(mhCasing.status, STATUS_NORMAL),
          eq(mhCasing.isRelease, IS_RELEASE_SHOW),
          vipLevelConds(mhCasing.vipLevel, notNewVisible, vipLevel),
        ))
        .limit(1)
    if (box) {
      playCategory.push({
        source_id: USE_AREA_CASING,
        name: (await getConfigValue('platform_casing', '')) || '盒中盒',
      })
    }
  }

  // goldenkey：hunxian-node 尚无 mh_goldenkey schema，暂跳过（旧 PHP source_id=9）

  {
    const [row] = await db
      .select({ id: mhKing.kingId })
      .from(mhKingPrize)
      .innerJoin(mhKing, eq(mhKing.kingId, mhKingPrize.kingId))
      .where(and(
        inArray(mhKingPrize.goodsId, goodsIds),
        eq(mhKingPrize.status, STATUS_NORMAL),
        eq(mhKing.status, STATUS_NORMAL),
        eq(mhKing.isRelease, IS_RELEASE_SHOW),
        vipLevelConds(mhKing.vipLevel, notNewVisible, vipLevel),
      ))
      .limit(1)
    if (row) {
      playCategory.push({
        source_id: USE_AREA_KING,
        name: (await getConfigValue('platform_king', '')) || '魔王賞',
      })
    }
  }

  {
    const [row] = await db
      .select({ id: mhTouch.touchId })
      .from(mhTouchPrize)
      .innerJoin(mhTouch, eq(mhTouch.touchId, mhTouchPrize.touchId))
      .where(and(
        inArray(mhTouchPrize.goodsId, goodsIds),
        eq(mhTouchPrize.status, STATUS_NORMAL),
        eq(mhTouch.status, STATUS_NORMAL),
        eq(mhTouch.isRelease, IS_RELEASE_SHOW),
        vipLevelConds(mhTouch.vipLevel, notNewVisible, vipLevel),
      ))
      .limit(1)
    if (row) {
      playCategory.push({
        source_id: USE_AREA_TOUCH,
        name: (await getConfigValue('platform_touch', '')) || '對對碰',
      })
    }
  }

  let redirectDiy = false
  if (!playCategory.length) {
    const [diy] = await db
      .select({ id: mhDiy.diyId })
      .from(mhDiy)
      .where(and(
        eq(mhDiy.goodsId, goodsId),
        eq(mhDiy.isRelease, IS_RELEASE_SHOW),
        eq(mhDiy.status, STATUS_NORMAL),
      ))
      .limit(1)
    redirectDiy = Boolean(diy)
  }

  return { redirect_diy: redirectDiy, play_category: playCategory }
}

type BoxListRow = {
  id: number
  name: string
  cover_pic: string
  price: number
  discounts_rate?: number
}

function mapBoxPrice(rows: BoxListRow[], idKey: string, domain: string) {
  return rows.map((item) => {
    const priceFen = Number(item.price ?? 0)
    const discountsRate = Number(item.discounts_rate ?? 0)
    const priceYuan = fenToYuan(priceFen)
    const realPrice = discountsRate > 0 && priceYuan > 1
      ? fenToYuan(bcMulDiv10(priceFen, discountsRate))
      : priceYuan
    return {
      [idKey]: item.id,
      name: item.name,
      cover_pic: getFullPath(item.cover_pic || '', domain),
      price: priceYuan,
      real_price: realPrice,
      discounts_rate: discountsRate,
    }
  })
}

async function vipChannelFilter(vipLevel: number) {
  const notNewVisible = Number(await getConfigValue('not_new_visible_box', '1'))
  return { notNewVisible, vipLevel }
}

// 对齐 ExhibitionService::getPlayBoxList（跳过 goldenkey）
export async function getBoxListByGoodsId(params: {
  goodsId: number
  sourceId: number
  page: number
  pageSize: number
  vipLevel: number
  channel: number
}) {
  const { goodsId, sourceId, page, pageSize, vipLevel, channel } = params
  const boxRows = await db
    .select({ goodsBoxId: mhGoodsBoxPrize.goodsBoxId })
    .from(mhGoodsBoxPrize)
    .where(and(
      eq(mhGoodsBoxPrize.goodsId, goodsId),
      eq(mhGoodsBoxPrize.status, STATUS_NORMAL),
    ))
  const goodsIds = [...new Set([...boxRows.map(r => r.goodsBoxId), goodsId])]
  if (!goodsIds.length) return { total: 0, list: [] }

  const { notNewVisible } = await vipChannelFilter(vipLevel)
  const domain = await getSourceDomainName()
  const offset = (page - 1) * pageSize

  const vipSql = !notNewVisible && vipLevel > 0
    ? sql`AND t.vip_level > 0 AND t.vip_level <= ${vipLevel}`
    : sql`AND t.vip_level <= ${vipLevel}`

  if (sourceId === USE_AREA_BOUNDLESS) {
    const rows = await db.execute(sql`
      SELECT t.boundless_id AS id, t.name, t.cover_pic, t.price, t.discounts_rate
      FROM mh_boundless t
      INNER JOIN mh_boundless_prize p ON p.boundless_id = t.boundless_id
      WHERE p.goods_id IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
        AND p.status = ${STATUS_NORMAL}
        AND t.is_release = ${IS_RELEASE_SHOW}
        AND t.status = ${STATUS_NORMAL}
        AND (t.channel & ${channel}) > 0
        ${vipSql}
      GROUP BY t.boundless_id, t.name, t.cover_pic, t.price, t.discounts_rate, t.weigh
      ORDER BY t.weigh DESC, t.boundless_id DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `)
    const countRows = await db.execute(sql`
      SELECT COUNT(*)::int AS total FROM (
        SELECT t.boundless_id
        FROM mh_boundless t
        INNER JOIN mh_boundless_prize p ON p.boundless_id = t.boundless_id
        WHERE p.goods_id IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
          AND p.status = ${STATUS_NORMAL}
          AND t.is_release = ${IS_RELEASE_SHOW}
          AND t.status = ${STATUS_NORMAL}
          AND (t.channel & ${channel}) > 0
          ${vipSql}
        GROUP BY t.boundless_id
      ) x
    `)
    const list = mapBoxPrice(rows.rows as BoxListRow[], 'boundless_id', domain)
    return { total: Number((countRows.rows[0] as { total: number })?.total ?? 0), list }
  }

  if (sourceId === USE_AREA_LIMITED) {
    // 对齐 LimitedModel::getLimitedListByGoodsid：普通奖池 + JSON 特殊赏
    const limitedIds = await getLimitedIdsContainingGoods(goodsIds)
    if (!limitedIds.length) return { total: 0, list: [] }
    const idList = sql.join(limitedIds.map(id => sql`${id}`), sql`, `)
    const rows = await db.execute(sql`
      SELECT t.limited_id AS id, t.name, t.cover_pic, t.price, t.discounts_rate
      FROM mh_limited t
      WHERE t.limited_id IN (${idList})
        AND t.is_release = ${IS_RELEASE_SHOW}
        AND t.status = ${STATUS_NORMAL}
        AND (t.channel & ${channel}) > 0
        ${vipSql}
      ORDER BY t.weigh DESC, t.limited_id DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `)
    const countRows = await db.execute(sql`
      SELECT COUNT(*)::int AS total
      FROM mh_limited t
      WHERE t.limited_id IN (${idList})
        AND t.is_release = ${IS_RELEASE_SHOW}
        AND t.status = ${STATUS_NORMAL}
        AND (t.channel & ${channel}) > 0
        ${vipSql}
    `)
    const list = mapBoxPrice(rows.rows as BoxListRow[], 'limited_id', domain)
    return { total: Number((countRows.rows[0] as { total: number })?.total ?? 0), list }
  }

  if (sourceId === USE_AREA_STAGES) {
    const rows = await db.execute(sql`
      SELECT t.stages_id AS id, t.name, t.cover_pic, t.price, 0 AS discounts_rate
      FROM mh_stages t
      INNER JOIN mh_stages_barrier_prize p ON p.stages_id = t.stages_id
      WHERE p.goods_id IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
        AND p.status = ${STATUS_NORMAL}
        AND t.is_release = ${IS_RELEASE_SHOW}
        AND t.status = ${STATUS_NORMAL}
        AND (t.channel & ${channel}) > 0
        ${vipSql}
      GROUP BY t.stages_id, t.name, t.cover_pic, t.price, t.weigh
      ORDER BY t.weigh DESC, t.stages_id DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `)
    const countRows = await db.execute(sql`
      SELECT COUNT(*)::int AS total FROM (
        SELECT t.stages_id
        FROM mh_stages t
        INNER JOIN mh_stages_barrier_prize p ON p.stages_id = t.stages_id
        WHERE p.goods_id IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
          AND p.status = ${STATUS_NORMAL}
          AND t.is_release = ${IS_RELEASE_SHOW}
          AND t.status = ${STATUS_NORMAL}
          AND (t.channel & ${channel}) > 0
          ${vipSql}
        GROUP BY t.stages_id
      ) x
    `)
    const list = mapBoxPrice(rows.rows as BoxListRow[], 'stages_id', domain)
    return { total: Number((countRows.rows[0] as { total: number })?.total ?? 0), list }
  }

  if (sourceId === USE_AREA_CASING) {
    const rows = await db.execute(sql`
      SELECT t.casing_id AS id, t.name, t.cover_pic, t.price, t.discounts_rate
      FROM mh_casing t
      WHERE t.is_release = ${IS_RELEASE_SHOW}
        AND t.status = ${STATUS_NORMAL}
        AND (t.channel & ${channel}) > 0
        ${vipSql}
        AND (
          t.casing_id IN (
            SELECT casing_id FROM mh_casing_prize
            WHERE attr_type = ${CASING_ATTR_GOODS}
              AND attr_value IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
              AND status = ${STATUS_NORMAL}
          )
          OR t.casing_id IN (
            SELECT casing_id FROM mh_casing_box_prize
            WHERE goods_id IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
              AND status = ${STATUS_NORMAL}
          )
        )
      ORDER BY t.weigh DESC, t.casing_id DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `)
    const countRows = await db.execute(sql`
      SELECT COUNT(*)::int AS total
      FROM mh_casing t
      WHERE t.is_release = ${IS_RELEASE_SHOW}
        AND t.status = ${STATUS_NORMAL}
        AND (t.channel & ${channel}) > 0
        ${vipSql}
        AND (
          t.casing_id IN (
            SELECT casing_id FROM mh_casing_prize
            WHERE attr_type = ${CASING_ATTR_GOODS}
              AND attr_value IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
              AND status = ${STATUS_NORMAL}
          )
          OR t.casing_id IN (
            SELECT casing_id FROM mh_casing_box_prize
            WHERE goods_id IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
              AND status = ${STATUS_NORMAL}
          )
        )
    `)
    const list = mapBoxPrice(rows.rows as BoxListRow[], 'casing_id', domain)
    return { total: Number((countRows.rows[0] as { total: number })?.total ?? 0), list }
  }

  if (sourceId === USE_AREA_KING) {
    const rows = await db.execute(sql`
      SELECT t.king_id AS id, t.name, t.cover_pic, t.price, t.discounts_rate
      FROM mh_king t
      INNER JOIN mh_king_prize p ON p.king_id = t.king_id
      WHERE p.goods_id IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
        AND p.status = ${STATUS_NORMAL}
        AND t.is_release = ${IS_RELEASE_SHOW}
        AND t.status = ${STATUS_NORMAL}
        AND (t.channel & ${channel}) > 0
        ${vipSql}
      GROUP BY t.king_id, t.name, t.cover_pic, t.price, t.discounts_rate, t.weigh, t.create_time
      ORDER BY t.weigh DESC, t.create_time DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `)
    const countRows = await db.execute(sql`
      SELECT COUNT(*)::int AS total FROM (
        SELECT t.king_id
        FROM mh_king t
        INNER JOIN mh_king_prize p ON p.king_id = t.king_id
        WHERE p.goods_id IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
          AND p.status = ${STATUS_NORMAL}
          AND t.is_release = ${IS_RELEASE_SHOW}
          AND t.status = ${STATUS_NORMAL}
          AND (t.channel & ${channel}) > 0
          ${vipSql}
        GROUP BY t.king_id
      ) x
    `)
    const list = mapBoxPrice(rows.rows as BoxListRow[], 'king_id', domain)
    return { total: Number((countRows.rows[0] as { total: number })?.total ?? 0), list }
  }

  if (sourceId === USE_AREA_TOUCH) {
    const rows = await db.execute(sql`
      SELECT t.touch_id AS id, t.name, t.cover_pic, t.price, t.discounts_rate
      FROM mh_touch t
      INNER JOIN mh_touch_prize p ON p.touch_id = t.touch_id
      WHERE p.goods_id IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
        AND p.status = ${STATUS_NORMAL}
        AND t.is_release = ${IS_RELEASE_SHOW}
        AND t.status = ${STATUS_NORMAL}
        AND (t.channel & ${channel}) > 0
        ${vipSql}
      GROUP BY t.touch_id, t.name, t.cover_pic, t.price, t.discounts_rate, t.weigh
      ORDER BY t.weigh DESC, t.touch_id DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `)
    const countRows = await db.execute(sql`
      SELECT COUNT(*)::int AS total FROM (
        SELECT t.touch_id
        FROM mh_touch t
        INNER JOIN mh_touch_prize p ON p.touch_id = t.touch_id
        WHERE p.goods_id IN (${sql.join(goodsIds.map(id => sql`${id}`), sql`, `)})
          AND p.status = ${STATUS_NORMAL}
          AND t.is_release = ${IS_RELEASE_SHOW}
          AND t.status = ${STATUS_NORMAL}
          AND (t.channel & ${channel}) > 0
          ${vipSql}
        GROUP BY t.touch_id
      ) x
    `)
    const list = mapBoxPrice(rows.rows as BoxListRow[], 'touch_id', domain)
    return { total: Number((countRows.rows[0] as { total: number })?.total ?? 0), list }
  }

  return { total: 0, list: [] }
}
