import 'server-only'
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoxCoinLog,
  mhBoutique,
  mhBoutiqueWinningLotteryAnimation,
  mhCoupon,
  mhGoods,
  mhIntegralLog,
  mhOrder,
  mhStagesBarrierPrize,
  mhStagesBarrierTickets,
  mhStagesOrder,
  mhStagesTicketLog,
  mhUser,
  mhUserCoupons,
  mhUserLotteryNum,
  mhUserLotteryNumRecords,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import {
  bcMulDiv10,
  bcMulInt,
  ceilToFenOrYuan,
  fenToYuan,
  getFullPath,
  getSourceDomainName,
} from '@/lib/client/format'
import { notifyStagesPaid } from '@/lib/client/stages-notify'
import {
  getBarrierById,
  requireReleasedStages,
  StagesError,
} from '@/lib/client/stages'
import { getHongKongNow, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const IS_RELEASE_HIDE = 0
const STATUS_DELETE = 1
const SOURCE_STAGES = 5 // OrderModel::FROM_BARRIER_ID
const PAY_MODE_INTEGRAL = 1
const PAY_MODE_BOX_COIN = 3
const IS_PAY_YES = 1
const IS_PAY_NO = 0
const INTEGRAL_TYPE_SUB = 2
const BUY_STAGES_SUB = 4 // IntegralLogModel::BUY_STAGES_SUB
const BOX_COIN_BUY_STAGES_SUB = 8 // BoxCoinLogModel::BUY_STAGES_SUB
const PLAY_TYPE_BARRIER = 5
const LOTTERY_BUY_STAGES_SUB = 5 // UserLotteryNumRecordsModel::BUY_STAGES_SUB
const SON_SOURCE_MILK_SUBSIDY = 1
const BOUTIQUE_KEY_STAGES = 'stages'
const USABLE_MODE_BAN = 1
const USABLE_MODE_ALLOW = 2
const ATTR_TYPE_FULL_SUB = 1
const TICKET_TYPE_SUB = 2

type CouponRow = {
  userCouponId: number
  couponId: number
  expireTime: number
  status: number
  attrType: number
  attrValue: number
  minPrice: number
  usableMode: number
  banStagesIds: string
}

async function generateOrderNo(prefix: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const m = toHongKongTimestamp(new Date()).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/)
    const stamp = m ? `${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}${m[6]}` : String(Date.now())
    const rand = String(Math.floor(Math.random() * 900000) + 100000)
    const orderNo = `${prefix}${stamp}${rand}`
    const [exist] = await db.select({ id: mhOrder.orderId }).from(mhOrder).where(eq(mhOrder.orderNo, orderNo)).limit(1)
    if (!exist) return orderNo
  }
  throw new StagesError('建立訂單失敗')
}

async function assertNotNewVisible(vipLevel: number, boxVipLevel: number) {
  const notNewVisible = Number(await getConfigValue('not_new_visible_box', '1'))
  if (!notNewVisible && vipLevel > 0 && boxVipLevel === 0) {
    throw new StagesError('非新客無法購買此箱')
  }
}

// 通关票清零窗口：东八区 23:58–00:03
function assertNotTicketClearWindow() {
  const hk = toHongKongTimestamp(new Date())
  const time = hk.slice(11, 19) // HH:mm:ss
  if (time >= '23:58:00' || time <= '00:03:00') {
    throw new StagesError('通關票清理中，請稍後再試')
  }
}

function parseBanIds(raw: string): number[] {
  try {
    const arr = raw ? JSON.parse(raw) as unknown : []
    return Array.isArray(arr) ? arr.map(Number).filter(n => Number.isFinite(n)) : []
  }
  catch {
    return []
  }
}

async function loadUseCoupon(userCouponId: number, uid: number, num: number): Promise<CouponRow | null> {
  const rows = await db
    .select({
      userCouponId: mhUserCoupons.userCouponId,
      couponId: mhUserCoupons.couponId,
      expireTime: mhUserCoupons.expireTime,
      status: mhUserCoupons.status,
      attrType: mhCoupon.attrType,
      attrValue: mhCoupon.attrValue,
      minPrice: mhCoupon.minPrice,
      usableMode: mhCoupon.usableMode,
      banStagesIds: mhCoupon.banStagesIds,
    })
    .from(mhUserCoupons)
    .leftJoin(mhCoupon, eq(mhCoupon.couponId, mhUserCoupons.couponId))
    .where(and(
      eq(mhUserCoupons.userCouponId, userCouponId),
      eq(mhUserCoupons.uid, uid),
      eq(mhUserCoupons.status, 0),
    ))
    .limit(1)
  const row = rows[0]
  if (!row || row.attrType == null) return null
  if (num > 1 && Number(row.attrType) !== ATTR_TYPE_FULL_SUB) return null
  return {
    userCouponId: Number(row.userCouponId),
    couponId: Number(row.couponId),
    expireTime: Number(row.expireTime),
    status: Number(row.status),
    attrType: Number(row.attrType),
    attrValue: Number(row.attrValue),
    minPrice: Number(row.minPrice),
    usableMode: Number(row.usableMode),
    banStagesIds: String(row.banStagesIds ?? ''),
  }
}

async function loadUseCouponByCouponId(couponId: number, uid: number, num: number): Promise<CouponRow | null> {
  const rows = await db
    .select({
      userCouponId: mhUserCoupons.userCouponId,
      couponId: mhUserCoupons.couponId,
      expireTime: mhUserCoupons.expireTime,
      status: mhUserCoupons.status,
      attrType: mhCoupon.attrType,
      attrValue: mhCoupon.attrValue,
      minPrice: mhCoupon.minPrice,
      usableMode: mhCoupon.usableMode,
      banStagesIds: mhCoupon.banStagesIds,
    })
    .from(mhUserCoupons)
    .leftJoin(mhCoupon, eq(mhCoupon.couponId, mhUserCoupons.couponId))
    .where(and(
      eq(mhUserCoupons.uid, uid),
      eq(mhUserCoupons.status, 0),
      eq(mhUserCoupons.couponId, couponId),
      eq(mhCoupon.status, 0),
    ))
    .limit(1)
  const row = rows[0]
  if (!row || row.attrType == null) return null
  if (num > 1 && Number(row.attrType) !== ATTR_TYPE_FULL_SUB) return null
  return {
    userCouponId: Number(row.userCouponId),
    couponId: Number(row.couponId),
    expireTime: Number(row.expireTime),
    status: Number(row.status),
    attrType: Number(row.attrType),
    attrValue: Number(row.attrValue),
    minPrice: Number(row.minPrice),
    usableMode: Number(row.usableMode),
    banStagesIds: String(row.banStagesIds ?? ''),
  }
}

async function loadSubmitCoupon(userCouponId: number, uid: number, num: number): Promise<CouponRow | null> {
  const rows = await db
    .select({
      userCouponId: mhUserCoupons.userCouponId,
      couponId: mhUserCoupons.couponId,
      expireTime: mhUserCoupons.expireTime,
      status: mhUserCoupons.status,
      attrType: mhCoupon.attrType,
      attrValue: mhCoupon.attrValue,
      minPrice: mhCoupon.minPrice,
      usableMode: mhCoupon.usableMode,
      banStagesIds: mhCoupon.banStagesIds,
      couponStatus: mhCoupon.status,
    })
    .from(mhUserCoupons)
    .leftJoin(mhCoupon, eq(mhCoupon.couponId, mhUserCoupons.couponId))
    .where(and(
      eq(mhUserCoupons.userCouponId, userCouponId),
      eq(mhUserCoupons.uid, uid),
      eq(mhCoupon.status, 0),
    ))
    .limit(1)
  const row = rows[0]
  if (!row || row.attrType == null) return null
  if (num > 1 && Number(row.attrType) !== ATTR_TYPE_FULL_SUB) return null

  if (Number(row.status) === 0) {
    return {
      userCouponId: Number(row.userCouponId),
      couponId: Number(row.couponId),
      expireTime: Number(row.expireTime),
      status: Number(row.status),
      attrType: Number(row.attrType),
      attrValue: Number(row.attrValue),
      minPrice: Number(row.minPrice),
      usableMode: Number(row.usableMode),
      banStagesIds: String(row.banStagesIds ?? ''),
    }
  }

  return loadUseCouponByCouponId(Number(row.couponId), uid, num)
}

function applyCouponToPrice(
  realFen: number,
  coupon: CouponRow,
  stagesId: number,
  num: number,
): { realFen: number, couponPrice: number } {
  if (coupon.status !== 0) throw new StagesError('優惠券未找到')
  if (coupon.expireTime > 0 && coupon.expireTime < Math.floor(Date.now() / 1000)) {
    throw new StagesError('優惠券已過期')
  }
  const banIds = parseBanIds(coupon.banStagesIds)
  if (coupon.usableMode === USABLE_MODE_BAN && banIds.includes(stagesId)) {
    throw new StagesError('優惠券不可用')
  }
  if (coupon.usableMode === USABLE_MODE_ALLOW && !banIds.includes(stagesId)) {
    throw new StagesError('優惠券不可用')
  }
  if (num > 1 && coupon.attrType !== ATTR_TYPE_FULL_SUB) {
    throw new StagesError('優惠券不可用')
  }
  if (realFen < coupon.minPrice) throw new StagesError('未滿足優惠券使用條件')

  let next = realFen
  let couponPrice = 0
  if (coupon.attrType === 1) {
    next = realFen - coupon.attrValue
    couponPrice = coupon.attrValue
  }
  else {
    const temp = realFen
    next = bcMulDiv10(realFen, coupon.attrValue)
    couponPrice = temp - next
  }
  return { realFen: next, couponPrice }
}

async function getStagesLevelsWithAnim() {
  const rows = await db
    .select({
      boutique_id: mhBoutique.boutiqueId,
      level_key: mhBoutique.levelKey,
      level_name: mhBoutique.levelName,
    })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_STAGES))
    .orderBy(asc(mhBoutique.boutiqueId))
  if (rows.length === 0) return []

  const animRows = await db
    .select({
      boutique_id: mhBoutiqueWinningLotteryAnimation.boutiqueId,
      animation_url: mhBoutiqueWinningLotteryAnimation.animationUrl,
    })
    .from(mhBoutiqueWinningLotteryAnimation)
    .where(inArray(
      mhBoutiqueWinningLotteryAnimation.boutiqueId,
      rows.map(r => r.boutique_id),
    ))
    .orderBy(sql`random()`)

  const animMap = new Map<number, string>()
  for (const a of animRows) {
    if (!animMap.has(a.boutique_id)) animMap.set(a.boutique_id, a.animation_url || '')
  }
  return rows.map(r => ({
    level_key: r.level_key,
    level_name: r.level_name,
    animation_url: animMap.get(r.boutique_id) ?? '',
  }))
}

async function assertBarrierHasPrize(stagesBarrierId: number) {
  const [prizeCount] = await db
    .select({ c: count() })
    .from(mhStagesBarrierPrize)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhStagesBarrierPrize.goodsId))
    .where(and(
      eq(mhStagesBarrierPrize.stagesBarrierId, stagesBarrierId),
      eq(mhStagesBarrierPrize.status, 0),
      eq(mhGoods.status, 0),
    ))
  if (Number(prizeCount?.c ?? 0) <= 0) throw new StagesError('商品已售罄')
}

// POST previewFirst — 仅第一关
export async function previewStagesFirst(
  uid: number,
  stagesBarrierId: number,
  num: number,
  userCouponId = 0,
) {
  if (!Number.isInteger(num) || num < 1 || num > 30) throw new StagesError('數量參數錯誤')
  const barrier = await getBarrierById(stagesBarrierId)
  if (!barrier) throw new StagesError('關卡未上架')
  if (Number(barrier.barrierNum) > 1) throw new StagesError('請選擇其他支付方式')

  const stages = await requireReleasedStages(Number(barrier.stagesId))
  const [user] = await db
    .select({ vipLevel: mhUser.vipLevel, integral: mhUser.integral, boxCoin: mhUser.boxCoin })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user) throw new StagesError('用戶不存在')
  if (user.vipLevel < stages.vipLevel) throw new StagesError('VIP等級不足，無法購買')

  await assertBarrierHasPrize(stagesBarrierId)

  let totalFen = bcMulInt(Number(stages.price), num)
  if (userCouponId > 0 && totalFen > 0) {
    const coupon = await loadUseCoupon(userCouponId, uid, num)
    if (!coupon) throw new StagesError('優惠券未找到')
    totalFen = applyCouponToPrice(totalFen, coupon, Number(stages.stagesId), num).realFen
  }

  const freeLotteryNum = await db
    .select({ num: mhUserLotteryNum.num })
    .from(mhUserLotteryNum)
    .where(and(
      eq(mhUserLotteryNum.uid, uid),
      eq(mhUserLotteryNum.masterId, Number(stages.stagesId)),
      eq(mhUserLotteryNum.playType, PLAY_TYPE_BARRIER),
    ))
    .limit(1)
    .then(r => Number(r[0]?.num ?? 0))

  const domain = await getSourceDomainName()
  return {
    stages_id: stages.stagesId,
    stages_barrier_id: barrier.stagesBarrierId,
    name: stages.name,
    cover_pic: getFullPath(stages.coverPic, domain),
    price: ceilToFenOrYuan(stages.price, true),
    num,
    total_price: ceilToFenOrYuan(totalFen, true),
    discounts_rate: 0,
    free_lottery_num: freeLotteryNum,
    user_integral: fenToYuan(user.integral),
    user_box_coin: fenToYuan(user.boxCoin),
  }
}

// POST submitFirst — 第一关现金/平台币/盲盒币/免费票
export async function submitStagesFirst(
  uid: number,
  stagesBarrierId: number,
  num: number,
  isIntegral: number,
  userCouponId = 0,
) {
  if (![1, 2, 3].includes(isIntegral)) throw new StagesError('暫不支援該支付方式')
  if (!Number.isInteger(num) || num < 1 || num > 30) throw new StagesError('數量參數錯誤')
  assertNotTicketClearWindow()

  if (isIntegral === 2) {
    const boxCoinSwitch = Number(await getConfigValue('box_coin_switch', '0'))
    if (boxCoinSwitch === 0) {
      const name = await getConfigValue('platform_box_coin', '盲盒幣')
      throw new StagesError(`${name}未開放`)
    }
  }

  const redis = getRedis()
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 5)
  else throw new StagesError('操作頻繁，請稍後重試')

  try {
    const barrier = await getBarrierById(stagesBarrierId)
    if (!barrier) throw new StagesError('關卡未上架')
    if (Number(barrier.barrierNum) > 1) throw new StagesError('請選擇其他支付方式')

    const stages = await requireReleasedStages(Number(barrier.stagesId))
    const [user] = await db
      .select({
        uid: mhUser.uid,
        vipLevel: mhUser.vipLevel,
        integral: mhUser.integral,
        boxCoin: mhUser.boxCoin,
        points: mhUser.points,
        nickname: mhUser.nickname,
        avatar: mhUser.avatar,
        userIdentity: mhUser.userIdentity,
        code: mhUser.code,
      })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user) throw new StagesError('用戶不存在')
    if (user.vipLevel < stages.vipLevel) throw new StagesError('VIP等級不足，無法購買')
    await assertNotNewVisible(user.vipLevel, stages.vipLevel)
    await assertBarrierHasPrize(stagesBarrierId)

    let freeLotteryId = 0
    let sonSourceId = 0
    if (isIntegral === 3) {
      sonSourceId = SON_SOURCE_MILK_SUBSIDY
      const [free] = await db
        .select({ id: mhUserLotteryNum.userLotteryNumId, num: mhUserLotteryNum.num })
        .from(mhUserLotteryNum)
        .where(and(
          eq(mhUserLotteryNum.uid, uid),
          eq(mhUserLotteryNum.masterId, Number(stages.stagesId)),
          eq(mhUserLotteryNum.playType, PLAY_TYPE_BARRIER),
        ))
        .limit(1)
      if (!free || Number(free.num) < num) throw new StagesError('免費抽獎次數不足')
      freeLotteryId = Number(free.id)
    }

    let couponPrice = 0
    const originalFen = bcMulInt(Number(stages.price), num)
    let realFen = originalFen
    let useCouponId = userCouponId

    if (useCouponId > 0 && realFen > 0) {
      const coupon = await loadSubmitCoupon(useCouponId, uid, num)
      if (!coupon) throw new StagesError('優惠券未找到')
      const applied = applyCouponToPrice(realFen, coupon, Number(stages.stagesId), num)
      realFen = applied.realFen
      couponPrice = applied.couponPrice
      useCouponId = coupon.userCouponId
    }

    realFen = ceilToFenOrYuan(realFen)
    couponPrice = ceilToFenOrYuan(couponPrice)

    let deIntegral = 0
    let deBoxCoin = 0
    let payPrice = realFen
    let payMode = PAY_MODE_INTEGRAL

    if (realFen > 0 && isIntegral === 1) {
      if (user.integral < realFen) throw new StagesError('平台幣不足')
      payPrice = 0
      deIntegral = realFen
    }
    else if (realFen > 0 && isIntegral === 2) {
      payMode = PAY_MODE_BOX_COIN
      if (user.boxCoin < realFen) throw new StagesError('盲盒幣不足')
      payPrice = 0
      deBoxCoin = realFen
    }
    else if (isIntegral === 3) {
      realFen = payPrice = deIntegral = deBoxCoin = useCouponId = couponPrice = 0
    }

    const now = getHongKongNow()
    const orderNo = await generateOrderNo('S')

    const orderId = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(mhOrder)
        .values({
          orderNo,
          uid,
          sourceId: SOURCE_STAGES,
          sonSourceId,
          masterId: Number(stages.stagesId),
          sonId: Number(barrier.stagesBarrierId),
          num,
          originalPrice: originalFen,
          price: payPrice,
          realPrice: realFen,
          integral: deIntegral,
          boxCoin: deBoxCoin,
          userCouponId: useCouponId,
          couponPrice,
          snapDiscountsRate: 0,
          payMode,
          payChannel: '',
          isPay: IS_PAY_NO,
          createTime: now,
          updateTime: now,
        })
        .returning({ orderId: mhOrder.orderId })
      const oid = order!.orderId

      if (useCouponId > 0) {
        const couponOk = await tx
          .update(mhUserCoupons)
          .set({ status: 1, updateTime: now })
          .where(and(
            eq(mhUserCoupons.userCouponId, useCouponId),
            eq(mhUserCoupons.uid, uid),
            eq(mhUserCoupons.status, 0),
          ))
          .returning({ id: mhUserCoupons.userCouponId })
        if (!couponOk[0]) throw new StagesError('建立訂單失敗')
        await redis.zadd(buildRedisKey('delayed_order'), Date.now() / 1000, String(oid))
      }

      if (payPrice <= 0) {
        await tx
          .update(mhOrder)
          .set({ isPay: IS_PAY_YES, payTime: now, updateTime: now })
          .where(eq(mhOrder.orderId, oid))

        if (isIntegral === 1 && deIntegral > 0) {
          const before = user.integral
          const updated = await tx
            .update(mhUser)
            .set({ integral: sql`${mhUser.integral} - ${deIntegral}` })
            .where(and(
              eq(mhUser.uid, uid),
              eq(mhUser.integral, before),
              sql`${mhUser.integral} >= ${deIntegral}`,
            ))
            .returning({ uid: mhUser.uid })
          if (!updated[0]) throw new StagesError('平台幣不足')
          await tx.insert(mhIntegralLog).values({
            uid, type: INTEGRAL_TYPE_SUB, before, num: deIntegral, after: before - deIntegral,
            introduce: '購買闖關賞抵扣', sourceId: BUY_STAGES_SUB, createTime: now,
          })
        }
        else if (isIntegral === 2 && deBoxCoin > 0) {
          const before = user.boxCoin
          const updated = await tx
            .update(mhUser)
            .set({ boxCoin: sql`${mhUser.boxCoin} - ${deBoxCoin}` })
            .where(and(
              eq(mhUser.uid, uid),
              eq(mhUser.boxCoin, before),
              sql`${mhUser.boxCoin} >= ${deBoxCoin}`,
            ))
            .returning({ uid: mhUser.uid })
          if (!updated[0]) throw new StagesError('盲盒幣不足')
          await tx.insert(mhBoxCoinLog).values({
            uid, type: INTEGRAL_TYPE_SUB, before, num: deBoxCoin, after: before - deBoxCoin,
            introduce: '購買闖關賞抵扣', sourceId: BOX_COIN_BUY_STAGES_SUB, createTime: now,
          })
        }
        else if (isIntegral === 3) {
          const updated = await tx
            .update(mhUserLotteryNum)
            .set({ num: sql`${mhUserLotteryNum.num} - ${num}`, updateTime: now })
            .where(and(
              eq(mhUserLotteryNum.uid, uid),
              eq(mhUserLotteryNum.masterId, Number(stages.stagesId)),
              eq(mhUserLotteryNum.playType, PLAY_TYPE_BARRIER),
              sql`${mhUserLotteryNum.num} >= ${num}`,
            ))
            .returning({ id: mhUserLotteryNum.userLotteryNumId })
          if (!updated[0]) throw new StagesError('免費抽獎次數不足')
          await tx.insert(mhUserLotteryNumRecords).values({
            userLotteryNumId: freeLotteryId,
            uid,
            playType: PLAY_TYPE_BARRIER,
            masterId: Number(stages.stagesId),
            sourceId: LOTTERY_BUY_STAGES_SUB,
            type: INTEGRAL_TYPE_SUB,
            num,
            remark: '購買闖關賞抵扣',
            createTime: now,
          })
        }

        await notifyStagesPaid(tx, oid, {
          uid: user.uid,
          nickname: user.nickname,
          avatar: user.avatar,
          points: user.points,
          userIdentity: user.userIdentity,
          code: user.code,
        })
      }

      return oid
    })

    const freeLeft = await db
      .select({ num: mhUserLotteryNum.num })
      .from(mhUserLotteryNum)
      .where(and(
        eq(mhUserLotteryNum.uid, uid),
        eq(mhUserLotteryNum.masterId, Number(stages.stagesId)),
        eq(mhUserLotteryNum.playType, PLAY_TYPE_BARRIER),
      ))
      .limit(1)
      .then(r => Number(r[0]?.num ?? 0))

    return {
      order_id: orderId,
      is_pay: 1,
      pay_channel: '',
      pay_data: {},
      free_lottery_num: freeLeft,
    }
  }
  finally {
    await redis.del(lockKey)
  }
}

// POST submitOther — 第二关及以后扣通关票
export async function submitStagesOther(uid: number, stagesBarrierId: number, num: number) {
  if (!Number.isInteger(num) || num < 1 || num > 30) throw new StagesError('數量參數錯誤')
  assertNotTicketClearWindow()

  const redis = getRedis()
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 5)
  else throw new StagesError('操作頻繁，請稍後重試')

  try {
    const barrier = await getBarrierById(stagesBarrierId)
    if (!barrier) throw new StagesError('關卡未上架')
    if (Number(barrier.barrierNum) <= 1) throw new StagesError('請選擇其他支付方式')

    const stages = await requireReleasedStages(Number(barrier.stagesId))
    const [user] = await db
      .select({
        uid: mhUser.uid,
        vipLevel: mhUser.vipLevel,
        points: mhUser.points,
        nickname: mhUser.nickname,
        avatar: mhUser.avatar,
        userIdentity: mhUser.userIdentity,
        code: mhUser.code,
      })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user) throw new StagesError('用戶不存在')
    if (user.vipLevel < stages.vipLevel) throw new StagesError('VIP等級不足，無法購買')
    await assertBarrierHasPrize(stagesBarrierId)

    const [barrierTicket] = await db
      .select()
      .from(mhStagesBarrierTickets)
      .where(and(
        eq(mhStagesBarrierTickets.uid, uid),
        eq(mhStagesBarrierTickets.stagesId, Number(barrier.stagesId)),
        eq(mhStagesBarrierTickets.stagesBarrierId, stagesBarrierId),
      ))
      .limit(1)
    if (!barrierTicket || Number(barrierTicket.ticket) < num) {
      throw new StagesError('通關票不足')
    }

    const now = getHongKongNow()
    const orderNo = await generateOrderNo('S')

    const orderId = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(mhOrder)
        .values({
          orderNo,
          uid,
          sourceId: SOURCE_STAGES,
          sonSourceId: 0,
          masterId: Number(barrier.stagesId),
          sonId: Number(barrier.stagesBarrierId),
          num,
          originalPrice: 0,
          price: 0,
          realPrice: 0,
          integral: 0,
          boxCoin: 0,
          userCouponId: 0,
          couponPrice: 0,
          snapDiscountsRate: 0,
          payMode: PAY_MODE_INTEGRAL,
          payChannel: '',
          isPay: IS_PAY_YES,
          payTime: now,
          createTime: now,
          updateTime: now,
        })
        .returning({ orderId: mhOrder.orderId })
      const oid = order!.orderId

      const before = Number(barrierTicket.ticket)
      const updated = await tx
        .update(mhStagesBarrierTickets)
        .set({
          ticket: sql`${mhStagesBarrierTickets.ticket} - ${num}`,
          updateTime: now,
        })
        .where(and(
          eq(mhStagesBarrierTickets.uid, uid),
          eq(mhStagesBarrierTickets.stagesId, Number(barrier.stagesId)),
          eq(mhStagesBarrierTickets.stagesBarrierId, stagesBarrierId),
          eq(mhStagesBarrierTickets.ticket, before),
          sql`${mhStagesBarrierTickets.ticket} >= ${num}`,
        ))
        .returning({ id: mhStagesBarrierTickets.stagesBarrierTicketsId })
      if (!updated[0]) throw new StagesError('通關票扣減失敗')

      await tx.insert(mhStagesTicketLog).values({
        uid,
        before,
        num,
        after: before - num,
        type: TICKET_TYPE_SUB,
        stagesId: Number(barrier.stagesId),
        stagesBarrierId,
        createTime: now,
      })

      await notifyStagesPaid(tx, oid, {
        uid: user.uid,
        nickname: user.nickname,
        avatar: user.avatar,
        points: user.points,
        userIdentity: user.userIdentity,
        code: user.code,
      })

      return oid
    })

    return {
      order_id: orderId,
      is_pay: 1,
    }
  }
  finally {
    await redis.del(lockKey)
  }
}

export async function getStagesPayOrderDetail(uid: number, orderId: number) {
  const [order] = await db
    .select({ orderId: mhOrder.orderId, uid: mhOrder.uid })
    .from(mhOrder)
    .where(and(eq(mhOrder.orderId, orderId), eq(mhOrder.uid, uid), eq(mhOrder.sourceId, SOURCE_STAGES)))
    .limit(1)
  if (!order) throw new StagesError('訂單未找到')

  const rows = await db
    .select({
      cover_pic: mhGoods.coverPic,
      name: mhGoods.name,
      level: mhStagesBarrierPrize.level,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      sort_num: mhStagesOrder.sortNum,
    })
    .from(mhStagesOrder)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhStagesOrder.goodsId))
    .leftJoin(mhStagesBarrierPrize, eq(mhStagesBarrierPrize.stagesBarrierPrizeId, mhStagesOrder.stagesBarrierPrizeId))
    .where(eq(mhStagesOrder.orderId, orderId))
    .orderBy(asc(mhStagesOrder.sortNum))

  const levels = await getStagesLevelsWithAnim()
  const levelMap = new Map(levels.map(l => [l.level_key, l]))
  const domain = await getSourceDomainName()

  let firstLevel = 0
  let firstData: { name: string, level: number, animation_url: string } | Record<string, never> = {}
  const list = rows.map((val) => {
    const lv = levelMap.get(Number(val.level))
    const levelName = lv?.level_name ?? '未知'
    const animationUrl = getFullPath(lv?.animation_url, domain)
    const item = {
      cover_pic: getFullPath(val.cover_pic, domain),
      name: val.name ?? '',
      level: Number(val.level ?? 0),
      level_name: levelName,
      price: fenToYuan(val.price),
      cost_price: fenToYuan(val.cost_price),
      recovery_price: fenToYuan(val.recovery_price),
      animation_url: animationUrl,
    }
    if (item.level > firstLevel) {
      firstLevel = item.level
      firstData = { name: item.name, level: item.level, animation_url: animationUrl }
    }
    return item
  })

  return { list, first: firstData, activity_reward: [] }
}
