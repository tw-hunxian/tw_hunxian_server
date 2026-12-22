import 'server-only'
import { and, count, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoxCoinLog,
  mhCoupon,
  mhIntegralLog,
  mhOrder,
  mhTouch,
  mhTouchGame,
  mhTouchPrize,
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
import { TouchError } from '@/lib/client/touch'
import { notifyTouchPaid } from '@/lib/client/touch-notify'
import { getHongKongNow, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const IS_RELEASE_HIDE = 0
const STATUS_DELETE = 1
const STATUS_NORMAL = 0
const IS_END_NO = 0
const FROM_TOUCH = 9 // OrderModel::FROM_TOUCH_ID
const PAY_MODE_INTEGRAL = 1
const PAY_MODE_BOX_COIN = 3
const IS_PAY_YES = 1
const IS_PAY_NO = 0
const INTEGRAL_TYPE_SUB = 2
const BUY_TOUCH_SUB_INTEGRAL = 20 // IntegralLogModel::BUY_TOUCH_SUB
const BUY_TOUCH_SUB_BOXCOIN = 9 // BoxCoinLogModel::BUY_TOUCH_SUB
const PLAY_TYPE_TOUCH = 9 // UserLotteryNumModel::PLAY_TYPE_TOUCH
const LOTTERY_BUY_TOUCH_SUB = 9 // UserLotteryNumRecordsModel::BUY_TOUCH_SUB
const SON_SOURCE_MILK_SUBSIDY = 1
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
  banTouchIds: string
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
  throw new TouchError('建立訂單失敗')
}

async function loadReleasedTouch(touchId: number) {
  const [box] = await db.select().from(mhTouch).where(eq(mhTouch.touchId, touchId)).limit(1)
  if (!box || box.isRelease === IS_RELEASE_HIDE || box.status === STATUS_DELETE) {
    throw new TouchError('對對碰未上架')
  }
  return box
}

async function assertNotNewVisible(vipLevel: number, boxVipLevel: number) {
  const notNewVisible = Number(await getConfigValue('not_new_visible_box', '1'))
  if (!notNewVisible && vipLevel > 0 && boxVipLevel === 0) {
    throw new TouchError('非新客無法購買此箱')
  }
}

async function assertNoUnfinishedGame(uid: number, touchId: number) {
  const [row] = await db
    .select({ id: mhTouchGame.touchGameId })
    .from(mhTouchGame)
    .where(and(
      eq(mhTouchGame.uid, uid),
      eq(mhTouchGame.touchId, touchId),
      eq(mhTouchGame.isEnd, IS_END_NO),
    ))
    .limit(1)
  if (row) throw new TouchError('尚有未完成的對局')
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
      banTouchIds: mhCoupon.banTouchIds,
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
    banTouchIds: String(row.banTouchIds ?? ''),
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
      banTouchIds: mhCoupon.banTouchIds,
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
    banTouchIds: String(row.banTouchIds ?? ''),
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
      banTouchIds: mhCoupon.banTouchIds,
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
      banTouchIds: String(row.banTouchIds ?? ''),
    }
  }

  return loadUseCouponByCouponId(Number(row.couponId), uid, num)
}

function applyCouponToPrice(
  realFen: number,
  coupon: CouponRow,
  touchId: number,
  num: number,
): { realFen: number, couponPrice: number } {
  if (coupon.status !== 0) throw new TouchError('優惠券未找到')
  if (coupon.expireTime > 0 && coupon.expireTime < Math.floor(Date.now() / 1000)) {
    throw new TouchError('優惠券已過期')
  }
  const banIds = parseBanIds(coupon.banTouchIds)
  if (coupon.usableMode === USABLE_MODE_BAN && banIds.includes(touchId)) {
    throw new TouchError('優惠券不可用')
  }
  if (coupon.usableMode === USABLE_MODE_ALLOW && !banIds.includes(touchId)) {
    throw new TouchError('優惠券不可用')
  }
  if (num > 1 && coupon.attrType !== ATTR_TYPE_FULL_SUB) {
    throw new TouchError('優惠券不可用')
  }
  if (realFen < coupon.minPrice) throw new TouchError('未滿足優惠券使用條件')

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

export async function previewTouchBuy(uid: number, touchId: number, userCouponId = 0) {
  const num = 1
  const box = await loadReleasedTouch(touchId)
  await assertNoUnfinishedGame(uid, touchId)

  const [user] = await db
    .select({ vipLevel: mhUser.vipLevel, integral: mhUser.integral, boxCoin: mhUser.boxCoin })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user) throw new TouchError('用戶不存在')
  if (user.vipLevel < box.vipLevel) throw new TouchError('VIP等級不足，無法購買')

  let totalFen = bcMulInt(Number(box.price), num)
  const rate = Number(box.discountsRate ?? 0)
  // 有折扣时不可用券；无折扣才可套券
  if (rate > 0) {
    totalFen = bcMulDiv10(totalFen, rate)
  }
  else if (userCouponId > 0 && totalFen > 0) {
    const coupon = await loadUseCoupon(userCouponId, uid, num)
    if (!coupon) throw new TouchError('優惠券未找到')
    totalFen = applyCouponToPrice(totalFen, coupon, touchId, num).realFen
  }

  const freeLotteryNum = await db
    .select({ num: mhUserLotteryNum.num })
    .from(mhUserLotteryNum)
    .where(and(
      eq(mhUserLotteryNum.uid, uid),
      eq(mhUserLotteryNum.masterId, touchId),
      eq(mhUserLotteryNum.playType, PLAY_TYPE_TOUCH),
    ))
    .limit(1)
    .then(r => Number(r[0]?.num ?? 0))

  const domain = await getSourceDomainName()
  return {
    touch_id: box.touchId,
    name: box.name,
    title: box.name,
    cover_pic: getFullPath(box.coverPic, domain),
    price: fenToYuan(box.price),
    num,
    total_price: fenToYuan(totalFen),
    discounts_rate: rate,
    free_lottery_num: freeLotteryNum,
    user_integral: fenToYuan(user.integral),
    user_box_coin: fenToYuan(user.boxCoin),
  }
}

export async function submitTouchBuy(
  uid: number,
  touchId: number,
  isIntegral: number,
  userCouponId = 0,
) {
  // 本批不含现金：1平台币 2盲盒币 3免费票
  if (![1, 2, 3].includes(isIntegral)) throw new TouchError('暫不支援該支付方式')
  const num = 1

  if (isIntegral === 2) {
    const boxCoinSwitch = Number(await getConfigValue('box_coin_switch', '0'))
    if (boxCoinSwitch === 0) {
      const name = await getConfigValue('platform_box_coin', '盲盒幣')
      throw new TouchError(`${name}未開放`)
    }
  }

  const redis = getRedis()
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 5)
  else throw new TouchError('操作頻繁，請稍後重試')

  try {
    const box = await loadReleasedTouch(touchId)
    await assertNoUnfinishedGame(uid, touchId)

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
    if (!user) throw new TouchError('用戶不存在')
    if (user.vipLevel < box.vipLevel) throw new TouchError('VIP等級不足，無法購買')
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
          eq(mhUserLotteryNum.masterId, touchId),
          eq(mhUserLotteryNum.playType, PLAY_TYPE_TOUCH),
        ))
        .limit(1)
      if (!free || Number(free.num) < num) throw new TouchError('免費抽獎次數不足')
      freeLotteryId = Number(free.id)
    }

    const [prizeCount] = await db
      .select({ c: count() })
      .from(mhTouchPrize)
      .where(and(eq(mhTouchPrize.touchId, touchId), eq(mhTouchPrize.status, STATUS_NORMAL)))
    if (Number(prizeCount?.c ?? 0) <= 0) throw new TouchError('商品已售罄')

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
      if (!coupon) throw new TouchError('優惠券未找到')
      const applied = applyCouponToPrice(realFen, coupon, touchId, num)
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
      if (user.integral < realFen) throw new TouchError('平台幣不足')
      payPrice = 0
      deIntegral = realFen
    }
    else if (realFen > 0 && isIntegral === 2) {
      payMode = PAY_MODE_BOX_COIN
      if (user.boxCoin < realFen) throw new TouchError('盲盒幣不足')
      payPrice = 0
      deBoxCoin = realFen
    }
    else if (isIntegral === 3) {
      realFen = payPrice = deIntegral = deBoxCoin = useCouponId = couponPrice = discountsRate = 0
    }

    const now = getHongKongNow()
    const orderNo = await generateOrderNo('T') // 订单前缀 T

    const orderId = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(mhOrder)
        .values({
          orderNo,
          uid,
          sourceId: FROM_TOUCH,
          sonSourceId,
          masterId: touchId,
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
        if (!couponOk[0]) throw new TouchError('建立訂單失敗')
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
          if (!updated[0]) throw new TouchError('平台幣不足')
          await tx.insert(mhIntegralLog).values({
            uid, type: INTEGRAL_TYPE_SUB, before, num: deIntegral, after: before - deIntegral,
            introduce: '購買對對碰抵扣', sourceId: BUY_TOUCH_SUB_INTEGRAL, createTime: now,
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
          if (!updated[0]) throw new TouchError('盲盒幣不足')
          await tx.insert(mhBoxCoinLog).values({
            uid, type: INTEGRAL_TYPE_SUB, before, num: deBoxCoin, after: before - deBoxCoin,
            introduce: '購買對對碰抵扣', sourceId: BUY_TOUCH_SUB_BOXCOIN, createTime: now,
          })
        }
        else if (isIntegral === 3) {
          const updated = await tx
            .update(mhUserLotteryNum)
            .set({ num: sql`${mhUserLotteryNum.num} - ${num}`, updateTime: now })
            .where(and(
              eq(mhUserLotteryNum.uid, uid),
              eq(mhUserLotteryNum.masterId, touchId),
              eq(mhUserLotteryNum.playType, PLAY_TYPE_TOUCH),
              sql`${mhUserLotteryNum.num} >= ${num}`,
            ))
            .returning({ id: mhUserLotteryNum.userLotteryNumId })
          if (!updated[0]) throw new TouchError('免費抽獎次數不足')
          await tx.insert(mhUserLotteryNumRecords).values({
            userLotteryNumId: freeLotteryId,
            uid,
            playType: PLAY_TYPE_TOUCH,
            masterId: touchId,
            sourceId: LOTTERY_BUY_TOUCH_SUB,
            type: INTEGRAL_TYPE_SUB,
            num,
            remark: '購買對對碰抵扣',
            createTime: now,
          })
        }

        await notifyTouchPaid(tx, oid, {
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
        eq(mhUserLotteryNum.masterId, touchId),
        eq(mhUserLotteryNum.playType, PLAY_TYPE_TOUCH),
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
