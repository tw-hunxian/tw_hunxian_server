import 'server-only'
import { and, count, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhGoods,
  mhPointsLog,
  mhPointsMall,
  mhPointsMallOrder,
  mhPrizeBag,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
  mhVipRule,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { setUserProfit } from '@/lib/client/limited-side-effects'
import {
  dbTimestampGte,
  getHongKongDateString,
  getHongKongNow,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const STATUS_NORMAL = 0
const SHELF_SHOW = 1
const TYPE_GOODS = 0
const TYPE_COUPON = 1
const IS_PAY_YES = 1
const GOODS_TYPE_POINTS = 3 // GoodsModel::GOODS_TYPE_POINTS
const POINTS_BUY_MALL_SUB = 1 // PointsLogModel::BUY_MALL_POINTS_SUB
const TYPE_SUB = 2
const PRIZE_SRC_POINTS_MALL = 20 // PrizeBagModel::SOURCE_POINTS_MALL
const COUPON_SRC_POINTS_MALL = 15 // UserCouponsModel::SOURCE_ID_POINTS_MALL
const EXPIRE_TYPE_DAY = 1

export class MallPointsError extends Error {
  constructor(message: string, public code = 1) {
    super(message)
    this.name = 'MallPointsError'
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

async function withUserLock<T>(uid: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (!locked) throw new MallPointsError('操作過於頻繁,請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
}

async function generateOrderNo(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const m = toHongKongTimestamp(new Date()).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/)
    const stamp = m ? `${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}${m[6]}` : String(Date.now())
    const rand = String(Math.floor(Math.random() * 900000) + 100000)
    const orderNo = `P${stamp}${rand}`
    const [exist] = await db
      .select({ id: mhPointsMallOrder.pointsMallOrderId })
      .from(mhPointsMallOrder)
      .where(eq(mhPointsMallOrder.orderNo, orderNo))
      .limit(1)
    if (!exist) return orderNo
  }
  throw new MallPointsError('建立訂單失敗')
}

async function assertDayExchangeLimit(uid: number, vipLevel: number) {
  const [rule] = await db
    .select({ dayPointsExchangeNum: mhVipRule.dayPointsExchangeNum })
    .from(mhVipRule)
    .where(and(eq(mhVipRule.vipLevel, vipLevel), eq(mhVipRule.status, STATUS_NORMAL)))
    .limit(1)
  if (!rule) throw new MallPointsError('VIP等級錯誤')
  const limit = Number(rule.dayPointsExchangeNum ?? 0)
  if (limit <= 0) return
  const todayStart = `${getHongKongDateString()}T00:00:00+08:00`
  const [row] = await db
    .select({ c: count() })
    .from(mhPointsMallOrder)
    .where(and(
      eq(mhPointsMallOrder.uid, uid),
      eq(mhPointsMallOrder.isPay, IS_PAY_YES),
      dbTimestampGte(mhPointsMallOrder.createTime, todayStart),
    ))
  if (Number(row?.c ?? 0) >= limit) {
    throw new MallPointsError('當日兌換次數已達上限')
  }
}

async function loadShelfMall(pointsMallId: number) {
  const [row] = await db
    .select()
    .from(mhPointsMall)
    .where(and(
      eq(mhPointsMall.pointsMallId, pointsMallId),
      eq(mhPointsMall.shelfStatus, SHELF_SHOW),
      eq(mhPointsMall.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!row) throw new MallPointsError('商城商品不存在')
  return row
}

export async function getUserVipLevel(uid: number) {
  const [user] = await db
    .select({ vipLevel: mhUser.vipLevel })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  return Number(user?.vipLevel ?? 0)
}

// GET /mallPoints/lists
export async function getMallPointsList(args: {
  uid: number
  userVipLevel: number
  page: number
  pageSize: number
  vipLevel: number
  type: number
}) {
  const domain = await getSourceDomainName()
  const offset = (args.page - 1) * args.pageSize

  const conditions = [
    eq(mhPointsMall.shelfStatus, SHELF_SHOW),
    eq(mhPointsMall.status, STATUS_NORMAL),
  ]
  if (args.type === 1) {
    // type=1：仅当前用户等级可达的商品
    conditions.push(sql`${mhPointsMall.vipLevel} <= ${args.userVipLevel}`)
  }
  if (args.vipLevel >= 0) {
    conditions.push(eq(mhPointsMall.vipLevel, args.vipLevel))
  }

  const where = and(...conditions)
  const [totalRow] = await db.select({ c: count() }).from(mhPointsMall).where(where)
  const rows = await db
    .select({
      pointsMallId: mhPointsMall.pointsMallId,
      stock: mhPointsMall.stock,
      vipLevel: mhPointsMall.vipLevel,
      type: mhPointsMall.type,
      mallPrice: mhPointsMall.price,
      mallCover: mhPointsMall.coverPic,
      goodsId: mhPointsMall.goodsId,
      goodsName: mhGoods.name,
      goodsCover: mhGoods.coverPic,
      goodsPrice: mhGoods.price,
      goodsCost: mhGoods.costPrice,
      couponName: mhCoupon.name,
    })
    .from(mhPointsMall)
    .leftJoin(mhGoods, and(
      eq(mhGoods.goodsId, mhPointsMall.goodsId),
      eq(mhPointsMall.type, TYPE_GOODS),
      eq(mhGoods.status, STATUS_NORMAL),
    ))
    .leftJoin(mhCoupon, and(
      eq(mhCoupon.couponId, mhPointsMall.goodsId),
      eq(mhPointsMall.type, TYPE_COUPON),
      eq(mhCoupon.status, STATUS_NORMAL),
    ))
    .where(where)
    .orderBy(desc(mhPointsMall.weigh), desc(mhPointsMall.pointsMallId))
    .limit(args.pageSize)
    .offset(offset)

  const list = rows.map((item) => {
    const isGoods = Number(item.type) === TYPE_GOODS
    const priceFen = isGoods ? Number(item.goodsPrice ?? 0) : Number(item.mallPrice ?? 0)
    const cover = isGoods ? (item.goodsCover || '') : (item.mallCover || '')
    return {
      points_mall_id: item.pointsMallId,
      stock: Number(item.stock),
      vip_level: Number(item.vipLevel),
      type: Number(item.type),
      name: isGoods ? (item.goodsName || '') : (item.couponName || ''),
      cover_pic: getFullPath(cover, domain),
      price: fenToYuan(priceFen),
      cost_price: fenToYuan(isGoods ? Number(item.goodsCost ?? 0) : 0),
      is_buy: args.userVipLevel >= Number(item.vipLevel) ? 1 : 0,
    }
  })

  return {
    total: Number(totalRow?.c ?? 0),
    page: args.page,
    page_size: args.pageSize,
    list,
  }
}

// GET /mallPoints/detail
export async function getMallPointsDetail(uid: number, userVipLevel: number, pointsMallId: number) {
  const mall = await loadShelfMall(pointsMallId)
  const domain = await getSourceDomainName()
  const data: Record<string, unknown> = {
    type: mall.type,
    stock: mall.stock,
    desc: '圖片僅供參考，請以實物為準',
    vip_level: mall.vipLevel,
    is_buy: userVipLevel >= mall.vipLevel ? 1 : 0,
    points_mall_id: mall.pointsMallId,
  }

  if (mall.type === TYPE_GOODS) {
    const [goods] = await db
      .select({
        name: mhGoods.name,
        coverPic: mhGoods.coverPic,
        price: mhGoods.price,
      })
      .from(mhGoods)
      .where(eq(mhGoods.goodsId, mall.goodsId))
      .limit(1)
    if (!goods) throw new MallPointsError('商品不存在')
    data.name = goods.name
    data.cover_pic = getFullPath(goods.coverPic, domain)
    data.price = fenToYuan(goods.price)
    data.size = '無'
    data.brand = '無'
    data.detail = '' // mh_goods 未迁 size/brand/detail 时占位
  }
  else if (mall.type === TYPE_COUPON) {
    const [coupon] = await db
      .select({ name: mhCoupon.name })
      .from(mhCoupon)
      .where(and(eq(mhCoupon.couponId, mall.goodsId), eq(mhCoupon.status, STATUS_NORMAL)))
      .limit(1)
    if (!coupon) throw new MallPointsError('商品不存在')
    data.name = coupon.name
    data.cover_pic = getFullPath(mall.coverPic, domain)
    data.price = fenToYuan(mall.price)
    data.size = ''
    data.brand = ''
    data.detail = ''
  }
  else {
    throw new MallPointsError('商品不存在')
  }

  return data
}

// POST /mallPoints/preview
export async function previewMallPoints(uid: number, userVipLevel: number, pointsMallId: number) {
  const mall = await loadShelfMall(pointsMallId)
  if (mall.stock <= 0) throw new MallPointsError('庫存不足')
  if (mall.vipLevel > userVipLevel) throw new MallPointsError('VIP等級不足')
  await assertDayExchangeLimit(uid, userVipLevel)

  const domain = await getSourceDomainName()
  const [user] = await db
    .select({ points: mhUser.points })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)

  const data: Record<string, unknown> = {
    num: 1,
    type: mall.type,
    points_mall_id: mall.pointsMallId,
    free_lottery_num: 0,
    discounts_rate: 0,
    user_integral: fenToYuan(user?.points ?? 0), // 弹层余额位复用；单位由前端 unit=積分
    user_box_coin: 0,
  }

  if (mall.type === TYPE_GOODS) {
    const [goods] = await db
      .select({
        name: mhGoods.name,
        coverPic: mhGoods.coverPic,
        price: mhGoods.price,
        goodsType: mhGoods.goodsType,
      })
      .from(mhGoods)
      .where(eq(mhGoods.goodsId, mall.goodsId))
      .limit(1)
    if (!goods || goods.goodsType !== GOODS_TYPE_POINTS) throw new MallPointsError('商品不存在')
    const priceYuan = fenToYuan(goods.price)
    data.name = goods.name
    data.cover_pic = getFullPath(goods.coverPic, domain)
    data.price = priceYuan
    data.total_price = priceYuan
  }
  else if (mall.type === TYPE_COUPON) {
    const [coupon] = await db
      .select({ name: mhCoupon.name })
      .from(mhCoupon)
      .where(and(eq(mhCoupon.couponId, mall.goodsId), eq(mhCoupon.status, STATUS_NORMAL)))
      .limit(1)
    if (!coupon) throw new MallPointsError('商品不存在')
    const priceYuan = fenToYuan(mall.price)
    data.name = coupon.name
    data.cover_pic = getFullPath(mall.coverPic, domain)
    data.price = priceYuan
    data.total_price = priceYuan
  }
  else {
    throw new MallPointsError('商品不存在')
  }

  return data
}

async function notifyPointsMallPaid(tx: Tx, orderId: number) {
  const [order] = await tx
    .select()
    .from(mhPointsMallOrder)
    .where(eq(mhPointsMallOrder.pointsMallOrderId, orderId))
    .limit(1)
  if (!order) throw new MallPointsError('訂單未找到')

  const [prize] = await tx
    .select({
      pointsMallId: mhPointsMall.pointsMallId,
      goodsId: mhPointsMall.goodsId,
      stock: mhPointsMall.stock,
      type: mhPointsMall.type,
    })
    .from(mhPointsMall)
    .where(and(
      eq(mhPointsMall.pointsMallId, order.mallPointsId),
      eq(mhPointsMall.shelfStatus, SHELF_SHOW),
      eq(mhPointsMall.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!prize) throw new MallPointsError('商城商品不存在')
  if (Number(prize.stock) < order.num) throw new MallPointsError('庫存不足')

  const stockRes = await tx
    .update(mhPointsMall)
    .set({ stock: sql`${mhPointsMall.stock} - ${order.num}` })
    .where(and(
      eq(mhPointsMall.pointsMallId, prize.pointsMallId),
      eq(mhPointsMall.shelfStatus, SHELF_SHOW),
      eq(mhPointsMall.status, STATUS_NORMAL),
      sql`${mhPointsMall.stock} >= ${order.num}`,
    ))
    .returning({ id: mhPointsMall.pointsMallId })
  if (stockRes.length === 0) throw new MallPointsError('庫存不足')

  const now = getHongKongNow()
  if (prize.type === TYPE_GOODS) {
    const [goods] = await tx
      .select({
        price: mhGoods.price,
        costPrice: mhGoods.costPrice,
        recoveryPrice: mhGoods.recoveryPrice,
      })
      .from(mhGoods)
      .where(eq(mhGoods.goodsId, prize.goodsId))
      .limit(1)
    if (!goods) throw new MallPointsError('商品不存在')
    await tx.insert(mhPrizeBag).values({
      uid: order.uid,
      orderId: order.pointsMallOrderId,
      goodsId: prize.goodsId,
      price: Number(goods.price),
      costPrice: Number(goods.costPrice),
      recoveryPrice: Number(goods.recoveryPrice),
      sourceId: PRIZE_SRC_POINTS_MALL,
      customData: JSON.stringify({ mall_points_id: order.mallPointsId }),
      createTime: now,
    })
    await setUserProfit(tx, order.uid, Number(goods.costPrice))
  }
  else if (prize.type === TYPE_COUPON) {
    const [coupon] = await tx
      .select({
        couponId: mhCoupon.couponId,
        expireType: mhCoupon.expireType,
        expireDay: mhCoupon.expireDay,
      })
      .from(mhCoupon)
      .where(eq(mhCoupon.couponId, prize.goodsId))
      .limit(1)
    if (!coupon) throw new MallPointsError('商品不存在')
    let expireTime = 0
    if (coupon.expireType === EXPIRE_TYPE_DAY) {
      const yesterdayEnd = Math.floor(new Date(`${getHongKongDateString()}T23:59:59+08:00`).getTime() / 1000) - 86400
      expireTime = yesterdayEnd + Number(coupon.expireDay) * 86400
    }
    const [uc] = await tx.insert(mhUserCoupons).values({
      uid: order.uid,
      couponId: coupon.couponId,
      expireTime,
      sourceId: COUPON_SRC_POINTS_MALL,
      createTime: now,
    }).returning({ id: mhUserCoupons.userCouponId })
    if (!uc) throw new MallPointsError('兌換失敗')
    await tx.insert(mhUserCouponsSourceRecord).values({
      userCouponId: uc.id,
      sendUid: 0,
      receiveUid: order.uid,
      couponId: coupon.couponId,
      sourceId: COUPON_SRC_POINTS_MALL,
      introduce: '積分兌換',
      createTime: now,
    })
  }
  else {
    throw new MallPointsError('商品類型錯誤')
  }
}

// POST /mallPoints/submit
export async function submitMallPoints(uid: number, userVipLevel: number, pointsMallId: number, num: number) {
  return withUserLock(uid, async () => {
    const mall = await loadShelfMall(pointsMallId)
    if (mall.stock < num) throw new MallPointsError('庫存不足')
    if (mall.vipLevel > userVipLevel) throw new MallPointsError('VIP等級不足')
    await assertDayExchangeLimit(uid, userVipLevel)

    const pointsName = (await getConfigValue('platform_points', '')) || '積分'
    let payPoints = 0
    let introduce = ''

    if (mall.type === TYPE_GOODS) {
      const [goods] = await db
        .select({ name: mhGoods.name, price: mhGoods.price, goodsType: mhGoods.goodsType })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, mall.goodsId))
        .limit(1)
      if (!goods || goods.goodsType !== GOODS_TYPE_POINTS) throw new MallPointsError('商品不存在')
      payPoints = Number(goods.price) * num
      introduce = `積分購買${goods.name}`
    }
    else if (mall.type === TYPE_COUPON) {
      const [coupon] = await db
        .select({ name: mhCoupon.name })
        .from(mhCoupon)
        .where(and(eq(mhCoupon.couponId, mall.goodsId), eq(mhCoupon.status, STATUS_NORMAL)))
        .limit(1)
      if (!coupon) throw new MallPointsError('商品不存在')
      payPoints = Number(mall.price) * num
      introduce = `積分購買${coupon.name}`
    }
    else {
      throw new MallPointsError('商品不存在')
    }

    if (payPoints <= 0) throw new MallPointsError('系統錯誤')

    const [user] = await db
      .select({ points: mhUser.points })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user || Number(user.points) < payPoints) {
      throw new MallPointsError(`${pointsName}不足`, 402)
    }

    const now = getHongKongNow()
    const orderNo = await generateOrderNo()

    return db.transaction(async (tx) => {
      const [order] = await tx.insert(mhPointsMallOrder).values({
        uid,
        orderNo,
        mallPointsId: mall.pointsMallId,
        goodsId: mall.goodsId,
        type: mall.type,
        isPay: IS_PAY_YES,
        points: payPoints,
        num,
        createTime: now,
      }).returning({
        pointsMallOrderId: mhPointsMallOrder.pointsMallOrderId,
        isPay: mhPointsMallOrder.isPay,
        orderNo: mhPointsMallOrder.orderNo,
      })
      if (!order) throw new MallPointsError('建立訂單失敗')

      const before = Number(user.points)
      const dec = await tx
        .update(mhUser)
        .set({ points: sql`${mhUser.points} - ${payPoints}` }) // mh_user 无 update_time
        .where(and(
          eq(mhUser.uid, uid),
          eq(mhUser.points, before),
          sql`${mhUser.points} >= ${payPoints}`,
        ))
        .returning({ uid: mhUser.uid })
      if (dec.length === 0) throw new MallPointsError(`${pointsName}不足`, 402)

      await tx.insert(mhPointsLog).values({
        uid,
        type: TYPE_SUB,
        before,
        num: payPoints,
        after: before - payPoints,
        introduce,
        sourceId: POINTS_BUY_MALL_SUB,
        createTime: now,
      })

      await notifyPointsMallPaid(tx, order.pointsMallOrderId)

      return {
        points_mall_order_id: order.pointsMallOrderId,
        order_id: order.pointsMallOrderId, // 预览弹层统一读 order_id
        is_pay: order.isPay,
        order_no: order.orderNo,
      }
    })
  })
}

// GET /mallPoints/payOrderInfo — 旧 where 误用 order_id；这里按 points_mall_order_id
export async function getMallPointsPayOrderInfo(uid: number, orderId: number) {
  const domain = await getSourceDomainName()
  const rows = await db
    .select({
      pointsMallOrderId: mhPointsMallOrder.pointsMallOrderId,
      goodsId: mhPointsMallOrder.goodsId,
      type: mhPointsMallOrder.type,
      goodsName: mhGoods.name,
      goodsCover: mhGoods.coverPic,
      goodsRecovery: mhGoods.recoveryPrice,
      couponName: mhCoupon.name,
      mallCover: mhPointsMall.coverPic,
    })
    .from(mhPointsMallOrder)
    .leftJoin(mhGoods, and(
      eq(mhGoods.goodsId, mhPointsMallOrder.goodsId),
      eq(mhPointsMallOrder.type, TYPE_GOODS),
    ))
    .leftJoin(mhCoupon, and(
      eq(mhCoupon.couponId, mhPointsMallOrder.goodsId),
      eq(mhPointsMallOrder.type, TYPE_COUPON),
    ))
    .leftJoin(mhPointsMall, eq(mhPointsMall.pointsMallId, mhPointsMallOrder.mallPointsId))
    .where(and(
      eq(mhPointsMallOrder.pointsMallOrderId, orderId),
      eq(mhPointsMallOrder.uid, uid),
    ))

  return rows.map((item) => {
    const isGoods = Number(item.type) === TYPE_GOODS
    return {
      points_mall_order_id: item.pointsMallOrderId,
      goods_id: item.goodsId,
      name: isGoods ? (item.goodsName || '') : (item.couponName || ''),
      cover_pic: getFullPath(isGoods ? (item.goodsCover || '') : (item.mallCover || ''), domain),
      recovery_price: fenToYuan(isGoods ? Number(item.goodsRecovery ?? 0) : 0),
    }
  })
}
