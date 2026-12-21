import 'server-only'
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoutique,
  mhBoutiqueWinningLotteryAnimation,
  mhBoxCoinLog,
  mhCoupon,
  mhGoods,
  mhIntegralLog,
  mhKing,
  mhKingOrder,
  mhKingPrize,
  mhOrder,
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
import { KingError } from '@/lib/client/king'
import { notifyKingPaid } from '@/lib/client/king-notify'
import { getHongKongNow, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const IS_RELEASE_HIDE = 0
const STATUS_DELETE = 1
const SOURCE_KING = 8 // OrderModel::FROM_KING_ID
const PAY_MODE_INTEGRAL = 1
const PAY_MODE_BOX_COIN = 3
const IS_PAY_YES = 1
const IS_PAY_NO = 0
const INTEGRAL_TYPE_SUB = 2
const BUY_KING_SUB = 18 // IntegralLogModel::BUY_KING_SUB
const BOX_COIN_BUY_KING_SUB = 5 // BoxCoinLogModel::BUY_KING_SUB
const PLAY_TYPE_KING = 8
const LOTTERY_BUY_KING_SUB = 8 // UserLotteryNumRecordsModel::BUY_KING_SUB
const SON_SOURCE_MILK_SUBSIDY = 1
const BOUTIQUE_KEY_KING = 'king'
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
  banKingIds: string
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
  throw new KingError('建立訂單失敗')
}

async function loadReleasedKing(kingId: number) {
  const [king] = await db.select().from(mhKing).where(eq(mhKing.kingId, kingId)).limit(1)
  if (!king || king.isRelease === IS_RELEASE_HIDE || king.status === STATUS_DELETE) {
    throw new KingError('魔王賞未上架')
  }
  return king
}

async function assertNotNewVisible(vipLevel: number, kingVipLevel: number) {
  const notNewVisible = Number(await getConfigValue('not_new_visible_box', '1'))
  if (!notNewVisible && vipLevel > 0 && kingVipLevel === 0) {
    throw new KingError('非新客無法購買此箱')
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
      banKingIds: mhCoupon.banKingIds,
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
    banKingIds: String(row.banKingIds ?? ''),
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
      banKingIds: mhCoupon.banKingIds,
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
      banKingIds: String(row.banKingIds ?? ''),
    }
  }

  return loadUseCouponByCouponId(Number(row.couponId), uid, num)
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
      banKingIds: mhCoupon.banKingIds,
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
    banKingIds: String(row.banKingIds ?? ''),
  }
}

function applyCouponToPrice(
  realFen: number,
  coupon: CouponRow,
  kingId: number,
  num: number,
): { realFen: number, couponPrice: number } {
  if (coupon.status !== 0) throw new KingError('優惠券未找到')
  if (coupon.expireTime > 0 && coupon.expireTime < Math.floor(Date.now() / 1000)) {
    throw new KingError('優惠券已過期')
  }
  const banIds = parseBanIds(coupon.banKingIds)
  if (coupon.usableMode === USABLE_MODE_BAN && banIds.includes(kingId)) {
    throw new KingError('優惠券不可用')
  }
  if (coupon.usableMode === USABLE_MODE_ALLOW && !banIds.includes(kingId)) {
    throw new KingError('優惠券不可用')
  }
  if (num > 1 && coupon.attrType !== ATTR_TYPE_FULL_SUB) {
    throw new KingError('優惠券不可用')
  }
  if (realFen < coupon.minPrice) throw new KingError('未滿足優惠券使用條件')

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

async function getKingLevelsWithAnim() {
  const rows = await db
    .select({
      boutique_id: mhBoutique.boutiqueId,
      level_key: mhBoutique.levelKey,
      level_name: mhBoutique.levelName,
    })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_KING))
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

export async function previewKingBuy(uid: number, kingId: number, num: number, userCouponId = 0) {
  if (!Number.isInteger(num) || num < 1 || num > 30) throw new KingError('數量參數錯誤')
  const king = await loadReleasedKing(kingId)
  const [user] = await db
    .select({ vipLevel: mhUser.vipLevel, integral: mhUser.integral, boxCoin: mhUser.boxCoin })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user) throw new KingError('用戶不存在')
  if (user.vipLevel < king.vipLevel) throw new KingError('VIP等級不足，無法購買')

  let totalFen = bcMulInt(Number(king.price), num)
  const rate = Number(king.discountsRate ?? 0)
  // 有折扣时不可用券；无折扣才可套券（对齐旧 preview）
  if (rate > 0) {
    totalFen = bcMulDiv10(totalFen, rate)
  }
  else if (userCouponId > 0 && totalFen > 0) {
    const coupon = await loadUseCoupon(userCouponId, uid, num)
    if (!coupon) throw new KingError('優惠券未找到')
    totalFen = applyCouponToPrice(totalFen, coupon, kingId, num).realFen
  }

  const freeLotteryNum = await db
    .select({ num: mhUserLotteryNum.num })
    .from(mhUserLotteryNum)
    .where(and(
      eq(mhUserLotteryNum.uid, uid),
      eq(mhUserLotteryNum.masterId, kingId),
      eq(mhUserLotteryNum.playType, PLAY_TYPE_KING),
    ))
    .limit(1)
    .then(r => Number(r[0]?.num ?? 0))

  const domain = await getSourceDomainName()
  return {
    king_id: king.kingId,
    name: king.name,
    title: king.name,
    cover_pic: getFullPath(king.coverPic, domain),
    price: fenToYuan(king.price), // 对齐旧 fenToYuan，不用 ceil
    num,
    total_price: fenToYuan(totalFen),
    discounts_rate: rate,
    free_lottery_num: freeLotteryNum,
    user_integral: fenToYuan(user.integral),
    user_box_coin: fenToYuan(user.boxCoin),
  }
}

export async function submitKingBuy(
  uid: number,
  kingId: number,
  num: number,
  isIntegral: number,
  userCouponId = 0,
) {
  // 本批不含现金：1平台币 2盲盒币 3免费票
  if (![1, 2, 3].includes(isIntegral)) throw new KingError('暫不支援該支付方式')
  if (!Number.isInteger(num) || num < 1 || num > 30) throw new KingError('數量參數錯誤')

  if (isIntegral === 2) {
    const boxCoinSwitch = Number(await getConfigValue('box_coin_switch', '0'))
    if (boxCoinSwitch === 0) {
      const name = await getConfigValue('platform_box_coin', '盲盒幣')
      throw new KingError(`${name}未開放`)
    }
  }

  const redis = getRedis()
  // 对齐旧 getUserGlobalLockKey：与一番赏等同全局锁
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 5)
  else throw new KingError('操作頻繁，請稍後重試')

  try {
    const king = await loadReleasedKing(kingId)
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
    if (!user) throw new KingError('用戶不存在')
    if (user.vipLevel < king.vipLevel) throw new KingError('VIP等級不足，無法購買')
    await assertNotNewVisible(user.vipLevel, king.vipLevel)

    let freeLotteryId = 0
    let sonSourceId = 0
    if (isIntegral === 3) {
      sonSourceId = SON_SOURCE_MILK_SUBSIDY
      const [free] = await db
        .select({ id: mhUserLotteryNum.userLotteryNumId, num: mhUserLotteryNum.num })
        .from(mhUserLotteryNum)
        .where(and(
          eq(mhUserLotteryNum.uid, uid),
          eq(mhUserLotteryNum.masterId, kingId),
          eq(mhUserLotteryNum.playType, PLAY_TYPE_KING),
        ))
        .limit(1)
      if (!free || Number(free.num) < num) throw new KingError('免費抽獎次數不足')
      freeLotteryId = Number(free.id)
    }

    const [prizeCount] = await db
      .select({ c: count() })
      .from(mhKingPrize)
      .where(and(eq(mhKingPrize.kingId, kingId), eq(mhKingPrize.status, 0)))
    if (Number(prizeCount?.c ?? 0) <= 0) throw new KingError('商品已售罄')

    let couponPrice = 0
    let originalFen = bcMulInt(Number(king.price), num)
    let realFen = originalFen
    let discountsRate = Number(king.discountsRate ?? 0)
    let useCouponId = userCouponId

    if (discountsRate > 0) {
      realFen = bcMulDiv10(realFen, discountsRate)
    }
    else if (useCouponId > 0 && realFen > 0) {
      const coupon = await loadSubmitCoupon(useCouponId, uid, num)
      if (!coupon) throw new KingError('優惠券未找到')
      const applied = applyCouponToPrice(realFen, coupon, kingId, num)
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
      if (user.integral < realFen) throw new KingError('平台幣不足')
      payPrice = 0
      deIntegral = realFen
    }
    else if (realFen > 0 && isIntegral === 2) {
      payMode = PAY_MODE_BOX_COIN
      if (user.boxCoin < realFen) throw new KingError('盲盒幣不足')
      payPrice = 0
      deBoxCoin = realFen
    }
    else if (isIntegral === 3) {
      // 免费票清零金额与券
      realFen = payPrice = deIntegral = deBoxCoin = useCouponId = couponPrice = discountsRate = 0
    }

    const now = getHongKongNow()
    const orderNo = await generateOrderNo('K')

    const orderId = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(mhOrder)
        .values({
          orderNo,
          uid,
          sourceId: SOURCE_KING,
          sonSourceId,
          masterId: kingId,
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
        if (!couponOk[0]) throw new KingError('建立訂單失敗')
        // 对齐旧 delayed_order：券核销后挂延迟队列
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
          if (!updated[0]) throw new KingError('平台幣不足')
          await tx.insert(mhIntegralLog).values({
            uid, type: INTEGRAL_TYPE_SUB, before, num: deIntegral, after: before - deIntegral,
            introduce: '購買魔王賞抵扣', sourceId: BUY_KING_SUB, createTime: now,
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
          if (!updated[0]) throw new KingError('盲盒幣不足')
          await tx.insert(mhBoxCoinLog).values({
            uid, type: INTEGRAL_TYPE_SUB, before, num: deBoxCoin, after: before - deBoxCoin,
            introduce: '購買魔王賞抵扣', sourceId: BOX_COIN_BUY_KING_SUB, createTime: now,
          })
        }
        else if (isIntegral === 3) {
          const updated = await tx
            .update(mhUserLotteryNum)
            .set({ num: sql`${mhUserLotteryNum.num} - ${num}`, updateTime: now })
            .where(and(
              eq(mhUserLotteryNum.uid, uid),
              eq(mhUserLotteryNum.masterId, kingId),
              eq(mhUserLotteryNum.playType, PLAY_TYPE_KING),
              sql`${mhUserLotteryNum.num} >= ${num}`,
            ))
            .returning({ id: mhUserLotteryNum.userLotteryNumId })
          if (!updated[0]) throw new KingError('免費抽獎次數不足')
          await tx.insert(mhUserLotteryNumRecords).values({
            userLotteryNumId: freeLotteryId,
            uid,
            playType: PLAY_TYPE_KING,
            masterId: kingId,
            sourceId: LOTTERY_BUY_KING_SUB,
            type: INTEGRAL_TYPE_SUB,
            num,
            remark: '購買魔王賞抵扣',
            createTime: now,
          })
        }

        await notifyKingPaid(tx, oid, {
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
        eq(mhUserLotteryNum.masterId, kingId),
        eq(mhUserLotteryNum.playType, PLAY_TYPE_KING),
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

export async function getKingPayOrderDetail(uid: number, orderId: number) {
  const [order] = await db
    .select({ orderId: mhOrder.orderId, uid: mhOrder.uid })
    .from(mhOrder)
    .where(and(eq(mhOrder.orderId, orderId), eq(mhOrder.uid, uid), eq(mhOrder.sourceId, SOURCE_KING)))
    .limit(1)
  if (!order) throw new KingError('訂單未找到')

  const rows = await db
    .select({
      cover_pic: mhGoods.coverPic,
      name: mhGoods.name,
      level: mhKingPrize.level,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      sort_num: mhKingOrder.sortNum,
    })
    .from(mhKingOrder)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhKingOrder.goodsId))
    .leftJoin(mhKingPrize, eq(mhKingPrize.kingPrizeId, mhKingOrder.kingPrizeId))
    .where(eq(mhKingOrder.orderId, orderId))
    .orderBy(asc(mhKingOrder.sortNum))

  const levels = await getKingLevelsWithAnim()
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

  return { list, first: firstData }
}
