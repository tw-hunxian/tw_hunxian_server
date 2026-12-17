import 'server-only'
import { and, asc, count, eq, gt, sql, sum } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoxCoinLog,
  mhCoupon,
  mhGoods,
  mhIntegralLog,
  mhLimited,
  mhLimitedAssociation,
  mhLimitedBox,
  mhLimitedOrder,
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
import { getLimitedLevels, LimitedError } from '@/lib/client/limited'
import { notifyLimitedPaid } from '@/lib/client/limited-notify'
import { getHongKongNow, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const IS_RELEASE_HIDE = 0
const STATUS_DELETE = 1
const SOURCE_LIMITED = 2
const PAY_MODE_INTEGRAL = 1
const PAY_MODE_BOX_COIN = 3
const IS_PAY_YES = 1
const IS_PAY_NO = 0
const INTEGRAL_TYPE_SUB = 2
const BUY_LIMITED_SUB = 2 // IntegralLogModel
const BOX_COIN_BUY_LIMITED_SUB = 7 // BoxCoinLogModel::BUY_LIMITED_SUB
const PLAY_TYPE_LIMITED = 2
const LOTTERY_BUY_LIMITED_SUB = 4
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
  banLimitedIds: string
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
  throw new LimitedError('建立訂單失敗')
}

async function getSurplus(limitedId: number, limitedBoxId: number) {
  const [row] = await db
    .select({ stock: sum(mhLimitedAssociation.stock) })
    .from(mhLimitedAssociation)
    .where(and(
      eq(mhLimitedAssociation.limitedId, limitedId),
      eq(mhLimitedAssociation.limitedBoxId, limitedBoxId),
      gt(mhLimitedAssociation.stock, 0),
    ))
  return Number(row?.stock ?? 0)
}

async function loadBoxAndLimited(limitedBoxId: number) {
  const [box] = await db.select().from(mhLimitedBox).where(eq(mhLimitedBox.limitedBoxId, limitedBoxId)).limit(1)
  if (!box) throw new LimitedError('箱子未找到')
  if (box.isFinish === 1) throw new LimitedError('箱子已售罄')
  const [limited] = await db.select().from(mhLimited).where(eq(mhLimited.limitedId, box.limitedId)).limit(1)
  if (!limited || limited.isRelease === IS_RELEASE_HIDE || limited.status === STATUS_DELETE) {
    throw new LimitedError('一番賞未上架')
  }
  return { box, limited }
}

async function assertLimitNum(
  uid: number,
  limitedId: number,
  limitedBoxId: number,
  limitNum: number,
  buyNum: number,
) {
  if (limitNum <= 0) return
  if (buyNum > limitNum) throw new LimitedError(`限購${limitNum}發`)
  const [row] = await db
    .select({ c: count() })
    .from(mhLimitedOrder)
    .where(and(
      eq(mhLimitedOrder.uid, uid),
      eq(mhLimitedOrder.limitedId, limitedId),
      eq(mhLimitedOrder.limitedBoxId, limitedBoxId),
    ))
  if (Number(row?.c ?? 0) + buyNum > limitNum) throw new LimitedError(`限購${limitNum}發`)
}

async function assertNotNewVisible(vipLevel: number, limitedVipLevel: number) {
  const notNewVisible = Number(await getConfigValue('not_new_visible_box', '1'))
  if (!notNewVisible && vipLevel > 0 && limitedVipLevel === 0) {
    throw new LimitedError('非新客無法購買此箱')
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
      banLimitedIds: mhCoupon.banLimitedIds,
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
    banLimitedIds: String(row.banLimitedIds ?? ''),
  }
}

function applyCouponToPrice(
  realFen: number,
  coupon: CouponRow,
  limitedId: number,
  num: number,
): { realFen: number, couponPrice: number } {
  if (coupon.status !== 0) throw new LimitedError('優惠券未找到')
  if (coupon.expireTime > 0 && coupon.expireTime < Math.floor(Date.now() / 1000)) {
    throw new LimitedError('優惠券已過期')
  }
  let banIds: number[] = []
  try {
    banIds = coupon.banLimitedIds ? JSON.parse(coupon.banLimitedIds) as number[] : []
  } catch {
    banIds = []
  }
  if (coupon.usableMode === USABLE_MODE_BAN && banIds.includes(limitedId)) {
    throw new LimitedError('優惠券不可用')
  }
  if (coupon.usableMode === USABLE_MODE_ALLOW && !banIds.includes(limitedId)) {
    throw new LimitedError('優惠券不可用')
  }
  if (num > 1 && coupon.attrType !== ATTR_TYPE_FULL_SUB) {
    throw new LimitedError('優惠券不可用')
  }
  if (realFen < coupon.minPrice) throw new LimitedError('未滿足優惠券使用條件')

  let next = realFen
  let couponPrice = 0
  if (coupon.attrType === 1) {
    next = realFen - coupon.attrValue
    couponPrice = coupon.attrValue
  } else {
    const temp = realFen
    next = bcMulDiv10(realFen, coupon.attrValue)
    couponPrice = temp - next
  }
  return { realFen: next, couponPrice }
}

export async function previewLimitedBuy(
  uid: number,
  limitedBoxId: number,
  num: number,
  isAll: number,
  userCouponId = 0,
) {
  if (isAll <= 0 && num <= 0) throw new LimitedError('非法請求')
  const { box, limited } = await loadBoxAndLimited(limitedBoxId)
  const [user] = await db
    .select({ vipLevel: mhUser.vipLevel, integral: mhUser.integral, boxCoin: mhUser.boxCoin })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user) throw new LimitedError('用戶不存在')
  if (user.vipLevel < limited.vipLevel) throw new LimitedError('VIP等級不足，無法購買')
  await assertNotNewVisible(user.vipLevel, limited.vipLevel)

  const redis = getRedis()
  const allKey = buildRedisKey(`limited:all:${box.limitedId}:${box.limitedBoxId}`)
  const allUid = Number((await redis.get(allKey)) ?? 0)
  if (allUid && allUid !== uid) throw new LimitedError('該箱正在被全收，請稍後再試')

  const surplus = await getSurplus(box.limitedId, box.limitedBoxId)
  if (surplus <= 0) throw new LimitedError('箱子已售罄')
  // 对齐旧 preview：is_all 时把 num 改成剩余库存
  if (isAll > 0) num = surplus
  if (num > surplus) throw new LimitedError(`庫存不足，剩餘${surplus}`)

  await assertLimitNum(uid, box.limitedId, box.limitedBoxId, limited.limitNum, num)

  let totalFen = bcMulInt(Number(limited.price), num)
  const rate = Number(limited.discountsRate ?? 0)
  if (rate > 0) {
    totalFen = bcMulDiv10(totalFen, rate)
  } else if (userCouponId > 0 && totalFen > 0) {
    const coupon = await loadUseCoupon(userCouponId, uid, num)
    if (!coupon) throw new LimitedError('優惠券未找到')
    totalFen = applyCouponToPrice(totalFen, coupon, box.limitedId, num).realFen
  }

  const freeLotteryNum = await db
    .select({ num: mhUserLotteryNum.num })
    .from(mhUserLotteryNum)
    .where(and(
      eq(mhUserLotteryNum.uid, uid),
      eq(mhUserLotteryNum.masterId, box.limitedId),
      eq(mhUserLotteryNum.playType, PLAY_TYPE_LIMITED),
    ))
    .limit(1)
    .then(r => Number(r[0]?.num ?? 0))

  const domain = await getSourceDomainName()
  return {
    limited_id: box.limitedId,
    limited_box_id: box.limitedBoxId,
    name: limited.name,
    cover_pic: getFullPath(limited.coverPic, domain),
    price: ceilToFenOrYuan(Number(limited.price), true),
    num,
    total_price: ceilToFenOrYuan(totalFen, true),
    discounts_rate: rate,
    free_lottery_num: freeLotteryNum,
    user_integral: fenToYuan(user.integral),
    user_box_coin: fenToYuan(user.boxCoin),
  }
}

export async function submitLimitedBuy(
  uid: number,
  limitedBoxId: number,
  num: number,
  isAll: number,
  isIntegral: number,
  userCouponId = 0,
) {
  // 本批不含现金：0 拒绝；1平台币 2盲盒币 3免费票
  if (![1, 2, 3].includes(isIntegral)) throw new LimitedError('暫不支援該支付方式')
  if (isAll <= 0 && num <= 0) throw new LimitedError('非法請求')

  if (isIntegral === 2) {
    const boxCoinSwitch = Number(await getConfigValue('box_coin_switch', '0'))
    if (boxCoinSwitch === 0) {
      const name = await getConfigValue('platform_box_coin', '盲盒幣')
      throw new LimitedError(`${name}未開放`)
    }
  }

  const redis = getRedis()
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 5)
  else throw new LimitedError('操作頻繁，請稍後重試')

  try {
    const { box, limited } = await loadBoxAndLimited(limitedBoxId)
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
      })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user) throw new LimitedError('用戶不存在')
    if (user.vipLevel < limited.vipLevel) throw new LimitedError('VIP等級不足，無法購買')
    await assertNotNewVisible(user.vipLevel, limited.vipLevel)

    let freeLotteryId = 0
    let sonSourceId = 0
    if (isIntegral === 3) {
      sonSourceId = SON_SOURCE_MILK_SUBSIDY
      const [free] = await db
        .select({ id: mhUserLotteryNum.userLotteryNumId, num: mhUserLotteryNum.num })
        .from(mhUserLotteryNum)
        .where(and(
          eq(mhUserLotteryNum.uid, uid),
          eq(mhUserLotteryNum.masterId, box.limitedId),
          eq(mhUserLotteryNum.playType, PLAY_TYPE_LIMITED),
        ))
        .limit(1)
      if (!free || Number(free.num) < num) throw new LimitedError('免費抽獎次數不足')
      freeLotteryId = Number(free.id)
    }

    await assertLimitNum(uid, box.limitedId, box.limitedBoxId, limited.limitNum, num)

    const surplus = await getSurplus(box.limitedId, box.limitedBoxId)
    if (num > surplus) throw new LimitedError(`庫存不足，剩餘${surplus}`)
    // 对齐旧 submit：全收时请求 num 必须等于剩余
    if (isAll > 0 && surplus !== num) throw new LimitedError(`庫存不足，剩餘${surplus}`)

    const allKey = buildRedisKey(`limited:all:${box.limitedId}:${box.limitedBoxId}`)
    const allUid = Number((await redis.get(allKey)) ?? 0)
    if (allUid && allUid !== uid) throw new LimitedError('該箱正在被全收，請稍後再試')
    if (isAll > 0) await redis.set(allKey, String(uid), 'EX', 30)

    let couponPrice = 0
    let originalFen = bcMulInt(Number(limited.price), num)
    let realFen = originalFen
    let discountsRate = Number(limited.discountsRate ?? 0)
    let useCouponId = userCouponId

    if (discountsRate > 0) {
      realFen = bcMulDiv10(realFen, discountsRate)
    } else if (useCouponId > 0 && realFen > 0) {
      const coupon = await loadUseCoupon(useCouponId, uid, num)
      if (!coupon) throw new LimitedError('優惠券未找到')
      const applied = applyCouponToPrice(realFen, coupon, box.limitedId, num)
      realFen = applied.realFen
      couponPrice = applied.couponPrice
    }

    realFen = ceilToFenOrYuan(realFen)
    couponPrice = ceilToFenOrYuan(couponPrice)

    let deIntegral = 0
    let deBoxCoin = 0
    let payPrice = realFen
    let payMode = PAY_MODE_INTEGRAL

    if (realFen > 0 && isIntegral === 1) {
      if (user.integral < realFen) throw new LimitedError('平台幣不足')
      payPrice = 0
      deIntegral = realFen
    } else if (realFen > 0 && isIntegral === 2) {
      payMode = PAY_MODE_BOX_COIN
      if (user.boxCoin < realFen) throw new LimitedError('盲盒幣不足')
      payPrice = 0
      deBoxCoin = realFen
    } else if (isIntegral === 3) {
      realFen = payPrice = deIntegral = deBoxCoin = useCouponId = couponPrice = discountsRate = 0
    }

    const now = getHongKongNow()
    const orderNo = await generateOrderNo('L')

    const orderId = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(mhOrder)
        .values({
          orderNo,
          uid,
          sourceId: SOURCE_LIMITED,
          sonSourceId,
          masterId: box.limitedId,
          sonId: box.limitedBoxId,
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
        if (!couponOk[0]) throw new LimitedError('建立訂單失敗')
        await redis.zadd(buildRedisKey('delayed_order'), Date.now() / 1000, String(oid))
      }

      // 平台币/盲盒币/免费票路径：price<=0 立即支付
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
          if (!updated[0]) throw new LimitedError('平台幣不足')
          await tx.insert(mhIntegralLog).values({
            uid, type: INTEGRAL_TYPE_SUB, before, num: deIntegral, after: before - deIntegral,
            introduce: '購買一番賞抵扣', sourceId: BUY_LIMITED_SUB, createTime: now,
          })
        } else if (isIntegral === 2 && deBoxCoin > 0) {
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
          if (!updated[0]) throw new LimitedError('盲盒幣不足')
          await tx.insert(mhBoxCoinLog).values({
            uid, type: INTEGRAL_TYPE_SUB, before, num: deBoxCoin, after: before - deBoxCoin,
            introduce: '購買一番賞抵扣', sourceId: BOX_COIN_BUY_LIMITED_SUB, createTime: now,
          })
        } else if (isIntegral === 3) {
          const updated = await tx
            .update(mhUserLotteryNum)
            .set({ num: sql`${mhUserLotteryNum.num} - ${num}`, updateTime: now })
            .where(and(
              eq(mhUserLotteryNum.uid, uid),
              eq(mhUserLotteryNum.masterId, box.limitedId),
              eq(mhUserLotteryNum.playType, PLAY_TYPE_LIMITED),
              sql`${mhUserLotteryNum.num} >= ${num}`,
            ))
            .returning({ id: mhUserLotteryNum.userLotteryNumId })
          if (!updated[0]) throw new LimitedError('免費抽獎次數不足')
          await tx.insert(mhUserLotteryNumRecords).values({
            userLotteryNumId: freeLotteryId,
            uid,
            playType: PLAY_TYPE_LIMITED,
            masterId: box.limitedId,
            sourceId: LOTTERY_BUY_LIMITED_SUB,
            type: INTEGRAL_TYPE_SUB,
            num,
            remark: '購買一番賞抵扣',
            createTime: now,
          })
        }

        await notifyLimitedPaid(tx, oid, {
          uid: user.uid,
          nickname: user.nickname,
          avatar: user.avatar,
          points: user.points,
          userIdentity: user.userIdentity,
        })
      }

      return oid
    })

    const freeLeft = await db
      .select({ num: mhUserLotteryNum.num })
      .from(mhUserLotteryNum)
      .where(and(
        eq(mhUserLotteryNum.uid, uid),
        eq(mhUserLotteryNum.masterId, box.limitedId),
        eq(mhUserLotteryNum.playType, PLAY_TYPE_LIMITED),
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
  } finally {
    await redis.del(lockKey)
  }
}

export async function getLimitedPayOrderDetail(uid: number, orderId: number) {
  const [order] = await db
    .select({ orderId: mhOrder.orderId, uid: mhOrder.uid })
    .from(mhOrder)
    .where(and(eq(mhOrder.orderId, orderId), eq(mhOrder.uid, uid), eq(mhOrder.sourceId, SOURCE_LIMITED)))
    .limit(1)
  if (!order) throw new LimitedError('訂單未找到')

  const rows = await db
    .select({
      cover_pic: mhGoods.coverPic,
      name: mhGoods.name,
      level: mhLimitedOrder.level,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
    })
    .from(mhLimitedOrder)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhLimitedOrder.goodsId))
    .where(eq(mhLimitedOrder.orderId, orderId))
    .orderBy(asc(mhLimitedOrder.sortNum))

  const levels = await getLimitedLevels()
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
      level: Number(val.level),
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
