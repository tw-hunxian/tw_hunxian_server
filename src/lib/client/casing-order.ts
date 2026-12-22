import 'server-only'
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoutique,
  mhBoutiqueWinningLotteryAnimation,
  mhBoxCoinLog,
  mhCasing,
  mhCasingPrize,
  mhCoupon,
  mhIntegralLog,
  mhOrder,
  mhUser,
  mhUserCoupons,
  mhUserLotteryNum,
  mhUserLotteryNumRecords,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { CasingError } from '@/lib/client/casing'
import { notifyCasingPaid } from '@/lib/client/casing-notify'
import {
  bcMulDiv10,
  bcMulInt,
  ceilToFenOrYuan,
  fenToYuan,
  getFullPath,
  getSourceDomainName,
} from '@/lib/client/format'
import { getHongKongNow, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const IS_RELEASE_HIDE = 0
const STATUS_DELETE = 1
const SOURCE_CASING = 6 // OrderModel::FROM_CASING_ID
const PAY_MODE_INTEGRAL = 1
const PAY_MODE_BOX_COIN = 3
const IS_PAY_YES = 1
const IS_PAY_NO = 0
const INTEGRAL_TYPE_SUB = 2
const BUY_CASING_SUB = 8 // IntegralLogModel::BUY_CASING_SUB
const BOX_COIN_BUY_CASING_SUB = 3 // BoxCoinLogModel::BUY_CASING_SUB
const PLAY_TYPE_CASING = 6 // UserLotteryNumModel::PLAY_TYPE_CASING
const LOTTERY_BUY_CASING_SUB = 6 // UserLotteryNumRecordsModel::BUY_CASING_SUB
const SON_SOURCE_MILK_SUBSIDY = 1
const BOUTIQUE_KEY_CASING = 'casing'
const USABLE_MODE_BAN = 1
const USABLE_MODE_ALLOW = 2
const ATTR_TYPE_FULL_SUB = 1

type CouponRow = {
  userCouponId: number
  couponId: number
  expireTime: number
  status: number
  attrType: number
  attrValue: number
  minPrice: number
  usableMode: number
  banCasingIds: string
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
  throw new CasingError('建立訂單失敗')
}

async function loadReleasedCasing(casingId: number) {
  const [box] = await db.select().from(mhCasing).where(eq(mhCasing.casingId, casingId)).limit(1)
  if (!box || box.isRelease === IS_RELEASE_HIDE || box.status === STATUS_DELETE) {
    throw new CasingError('盒中盒未上架')
  }
  return box
}

async function assertNotNewVisible(vipLevel: number, boxVipLevel: number) {
  const notNewVisible = Number(await getConfigValue('not_new_visible_box', '1'))
  if (!notNewVisible && vipLevel > 0 && boxVipLevel === 0) {
    throw new CasingError('非新客無法購買此箱')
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
      banCasingIds: mhCoupon.banCasingIds,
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
    banCasingIds: String(row.banCasingIds ?? ''),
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
      banCasingIds: mhCoupon.banCasingIds,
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
    banCasingIds: String(row.banCasingIds ?? ''),
  }
}

// 对齐 getUserCoupon + getSameCoupon：券已用则换同模板未用券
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
      banCasingIds: mhCoupon.banCasingIds,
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
      banCasingIds: String(row.banCasingIds ?? ''),
    }
  }

  return loadUseCouponByCouponId(Number(row.couponId), uid, num)
}

function applyCouponToPrice(
  realFen: number,
  coupon: CouponRow,
  casingId: number,
  num: number,
): { realFen: number, couponPrice: number } {
  if (coupon.status !== 0) throw new CasingError('優惠券未找到')
  if (coupon.expireTime > 0 && coupon.expireTime < Math.floor(Date.now() / 1000)) {
    throw new CasingError('優惠券已過期')
  }
  const banIds = parseBanIds(coupon.banCasingIds)
  if (coupon.usableMode === USABLE_MODE_BAN && banIds.includes(casingId)) {
    throw new CasingError('優惠券不可用')
  }
  if (coupon.usableMode === USABLE_MODE_ALLOW && !banIds.includes(casingId)) {
    throw new CasingError('優惠券不可用')
  }
  if (num > 1 && coupon.attrType !== ATTR_TYPE_FULL_SUB) {
    throw new CasingError('優惠券不可用')
  }
  if (realFen < coupon.minPrice) throw new CasingError('未滿足優惠券使用條件')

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

async function getCasingLevelsWithAnim() {
  const rows = await db
    .select({
      boutique_id: mhBoutique.boutiqueId,
      level_key: mhBoutique.levelKey,
      level_name: mhBoutique.levelName,
    })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_CASING))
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

export async function previewCasingBuy(uid: number, casingId: number, num: number, userCouponId = 0) {
  if (!Number.isInteger(num) || num < 1 || num > 30) throw new CasingError('數量參數錯誤')
  const box = await loadReleasedCasing(casingId)
  const [user] = await db
    .select({ vipLevel: mhUser.vipLevel, integral: mhUser.integral, boxCoin: mhUser.boxCoin })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user) throw new CasingError('用戶不存在')
  if (user.vipLevel < box.vipLevel) throw new CasingError('VIP等級不足，無法購買')

  let totalFen = bcMulInt(Number(box.price), num)
  const rate = Number(box.discountsRate ?? 0)
  // 有折扣时不可用券；无折扣才可套券（对齐旧 preview）
  if (rate > 0) {
    totalFen = bcMulDiv10(totalFen, rate)
  }
  else if (userCouponId > 0 && totalFen > 0) {
    const coupon = await loadUseCoupon(userCouponId, uid, num)
    if (!coupon) throw new CasingError('優惠券未找到')
    totalFen = applyCouponToPrice(totalFen, coupon, casingId, num).realFen
  }

  const freeLotteryNum = await db
    .select({ num: mhUserLotteryNum.num })
    .from(mhUserLotteryNum)
    .where(and(
      eq(mhUserLotteryNum.uid, uid),
      eq(mhUserLotteryNum.masterId, casingId),
      eq(mhUserLotteryNum.playType, PLAY_TYPE_CASING),
    ))
    .limit(1)
    .then(r => Number(r[0]?.num ?? 0))

  const domain = await getSourceDomainName()
  return {
    casing_id: box.casingId,
    name: box.name,
    cover_pic: getFullPath(box.coverPic, domain),
    price: ceilToFenOrYuan(box.price, true),
    num,
    total_price: ceilToFenOrYuan(totalFen, true),
    discounts_rate: rate,
    free_lottery_num: freeLotteryNum,
    user_integral: fenToYuan(user.integral),
    user_box_coin: fenToYuan(user.boxCoin),
  }
}

export async function submitCasingBuy(
  uid: number,
  casingId: number,
  num: number,
  isIntegral: number,
  userCouponId = 0,
) {
  // 本批不含现金：1平台币 2盲盒币 3免费票
  if (![1, 2, 3].includes(isIntegral)) throw new CasingError('暫不支援該支付方式')
  if (!Number.isInteger(num) || num < 1 || num > 30) throw new CasingError('數量參數錯誤')

  if (isIntegral === 2) {
    const boxCoinSwitch = Number(await getConfigValue('box_coin_switch', '0'))
    if (boxCoinSwitch === 0) {
      const name = await getConfigValue('platform_box_coin', '盲盒幣')
      throw new CasingError(`${name}未開放`)
    }
  }

  const redis = getRedis()
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 5)
  else throw new CasingError('操作頻繁，請稍後重試')

  try {
    const box = await loadReleasedCasing(casingId)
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
    if (!user) throw new CasingError('用戶不存在')
    if (user.vipLevel < box.vipLevel) throw new CasingError('VIP等級不足，無法購買')
    await assertNotNewVisible(user.vipLevel, box.vipLevel)

    let freeLotteryId = 0
    let sonSourceId = 0
    if (isIntegral === 3) {
      sonSourceId = SON_SOURCE_MILK_SUBSIDY
      const [free] = await db
        .select({ id: mhUserLotteryNum.userLotteryNumId, num: mhUserLotteryNum.num })
        .from(mhUserLotteryNum)
        .where(and(
          eq(mhUserLotteryNum.uid, uid),
          eq(mhUserLotteryNum.masterId, casingId),
          eq(mhUserLotteryNum.playType, PLAY_TYPE_CASING),
        ))
        .limit(1)
      if (!free || Number(free.num) < num) throw new CasingError('免費抽獎次數不足')
      freeLotteryId = Number(free.id)
    }

    const [prizeCount] = await db
      .select({ c: count() })
      .from(mhCasingPrize)
      .where(and(eq(mhCasingPrize.casingId, casingId), eq(mhCasingPrize.status, 0)))
    if (Number(prizeCount?.c ?? 0) <= 0) throw new CasingError('商品已售罄')

    let couponPrice = 0
    const originalFen = bcMulInt(Number(box.price), num)
    let realFen = originalFen
    let discountsRate = Number(box.discountsRate ?? 0)
    let useCouponId = userCouponId

    if (discountsRate > 0) {
      realFen = bcMulDiv10(realFen, discountsRate)
    }
    else if (useCouponId > 0 && realFen > 0) {
      const coupon = await loadSubmitCoupon(useCouponId, uid, num)
      if (!coupon) throw new CasingError('優惠券未找到')
      const applied = applyCouponToPrice(realFen, coupon, casingId, num)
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
      if (user.integral < realFen) throw new CasingError('平台幣不足')
      payPrice = 0
      deIntegral = realFen
    }
    else if (realFen > 0 && isIntegral === 2) {
      payMode = PAY_MODE_BOX_COIN
      if (user.boxCoin < realFen) throw new CasingError('盲盒幣不足')
      payPrice = 0
      deBoxCoin = realFen
    }
    else if (isIntegral === 3) {
      realFen = payPrice = deIntegral = deBoxCoin = useCouponId = couponPrice = discountsRate = 0
    }

    const now = getHongKongNow()
    const orderNo = await generateOrderNo('C') // 订单前缀 C

    const orderId = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(mhOrder)
        .values({
          orderNo,
          uid,
          sourceId: SOURCE_CASING,
          sonSourceId,
          masterId: casingId,
          sonId: 0,
          num,
          originalPrice: originalFen,
          price: payPrice,
          realPrice: realFen,
          integral: deIntegral,
          boxCoin: deBoxCoin,
          userCouponId: useCouponId,
          couponPrice,
          snapDiscountsRate: discountsRate,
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
        if (!couponOk[0]) throw new CasingError('建立訂單失敗')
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
          if (!updated[0]) throw new CasingError('平台幣不足')
          await tx.insert(mhIntegralLog).values({
            uid, type: INTEGRAL_TYPE_SUB, before, num: deIntegral, after: before - deIntegral,
            introduce: '購買盒中盒抵扣', sourceId: BUY_CASING_SUB, createTime: now,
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
          if (!updated[0]) throw new CasingError('盲盒幣不足')
          await tx.insert(mhBoxCoinLog).values({
            uid, type: INTEGRAL_TYPE_SUB, before, num: deBoxCoin, after: before - deBoxCoin,
            introduce: '購買盒中盒抵扣', sourceId: BOX_COIN_BUY_CASING_SUB, createTime: now,
          })
        }
        else if (isIntegral === 3) {
          const updated = await tx
            .update(mhUserLotteryNum)
            .set({ num: sql`${mhUserLotteryNum.num} - ${num}`, updateTime: now })
            .where(and(
              eq(mhUserLotteryNum.uid, uid),
              eq(mhUserLotteryNum.masterId, casingId),
              eq(mhUserLotteryNum.playType, PLAY_TYPE_CASING),
              sql`${mhUserLotteryNum.num} >= ${num}`,
            ))
            .returning({ id: mhUserLotteryNum.userLotteryNumId })
          if (!updated[0]) throw new CasingError('免費抽獎次數不足')
          await tx.insert(mhUserLotteryNumRecords).values({
            userLotteryNumId: freeLotteryId,
            uid,
            playType: PLAY_TYPE_CASING,
            masterId: casingId,
            sourceId: LOTTERY_BUY_CASING_SUB,
            type: INTEGRAL_TYPE_SUB,
            num,
            remark: '購買盒中盒抵扣',
            createTime: now,
          })
        }

        await notifyCasingPaid(tx, oid, {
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
        eq(mhUserLotteryNum.masterId, casingId),
        eq(mhUserLotteryNum.playType, PLAY_TYPE_CASING),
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

export async function getCasingPayOrderDetail(uid: number, orderId: number) {
  const [order] = await db
    .select({ orderId: mhOrder.orderId, uid: mhOrder.uid })
    .from(mhOrder)
    .where(and(eq(mhOrder.orderId, orderId), eq(mhOrder.uid, uid), eq(mhOrder.sourceId, SOURCE_CASING)))
    .limit(1)
  if (!order) throw new CasingError('訂單未找到')

  // 对齐 CasingOrderModel::getPayOrderDetail：商品 ∪ 嵌套箱子
  const rows = await db.execute(sql`
    SELECT o.casing_order_id, o.goods_id, o.attr_type, p.level,
           g.name, g.cover_pic, g.price, g.cost_price, g.recovery_price, g.goods_type
    FROM mh_casing_order AS o
    LEFT JOIN mh_casing_prize AS p ON p.casing_prize_id = o.casing_prize_id
    LEFT JOIN mh_goods AS g ON g.goods_id = o.goods_id
    WHERE o.order_id = ${orderId} AND o.uid = ${uid} AND o.attr_type = 1
    UNION ALL
    SELECT o.casing_order_id, o.goods_id, o.attr_type, p.level,
           b.name, b.cover_pic, 0 AS price, 0 AS cost_price, 0 AS recovery_price, 0 AS goods_type
    FROM mh_casing_order AS o
    LEFT JOIN mh_casing_prize AS p ON p.casing_prize_id = o.casing_prize_id
    LEFT JOIN mh_casing_box AS b ON b.casing_box_id = o.attr_value
    WHERE o.order_id = ${orderId} AND o.uid = ${uid} AND o.attr_type = 2
  `)

  const listRows = rows.rows as Array<{
    casing_order_id: number
    goods_id: number
    attr_type: number
    level: number | null
    name: string | null
    cover_pic: string | null
    price: number | null
    cost_price: number | null
    recovery_price: number | null
    goods_type: number | null
  }>

  const levels = await getCasingLevelsWithAnim()
  const levelMap = new Map(levels.map(l => [l.level_key, l]))
  const domain = await getSourceDomainName()

  let firstLevel = 0
  let firstData: { name: string, level: number, animation_url: string } | Record<string, never> = {}
  const list = listRows.map((val) => {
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
      attr_type: Number(val.attr_type ?? 0),
      goods_id: Number(val.goods_id ?? 0),
    }
    if (item.level > firstLevel) {
      firstLevel = item.level
      firstData = { name: item.name, level: item.level, animation_url: animationUrl }
    }
    return item
  })

  return { list, first: firstData }
}
