import 'server-only'
import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhExpress,
  mhGoods,
  mhShippingOrder,
  mhShippingOrderExpress,
  mhShippingOrderExpressGoods,
  mhShippingOrderGoods,
  mhUser,
} from '@/db/schema'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const STATUS_NORMAL = 0
const IS_PAY_YES = 1
const IS_FAILED_NO = 0
const NOT_SEND = 0
const SEND = 1
const NOT_RECEIVE = 0
const RECEIVE = 1

export class ShippingOrderError extends Error {
  constructor(message: string, public code = 1) {
    super(message)
    this.name = 'ShippingOrderError'
  }
}

function formatHongKongTime(date: Date | string | null | undefined): string {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  return toHongKongTimestamp(d).replace('T', ' ').slice(0, 19) // YYYY-MM-DD HH:mm:ss
}

async function withUserLock<T>(uid: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 1, 'NX') // 对齐旧 block($key, 1)
  if (!locked) throw new ShippingOrderError('操作頻繁，請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
}

// 对齐 ShippingOrderService::handleExpressData；$isSend=0 未发货列表固定 send_status=1
function handleExpressData<T extends {
  price: number
  num: number
  cover_pic: string
  is_send?: number
  is_receive?: number
}>(rows: T[], isSend = 0) {
  return rows.map((it) => {
    const sendStatus = isSend === 0
      ? 1
      : (Number(it.is_send) === 1 && Number(it.is_receive) === 1 ? 3 : 2) // 对齐旧 PHP 运算符语义
    return {
      ...it,
      send_status: sendStatus,
      total_price: fenToYuan(Number(it.price) * Number(it.num)),
      price: fenToYuan(it.price),
      cover_pic: it.cover_pic,
    }
  })
}

async function getOrderGoodsList(shippingOrderId: number, domain: string) {
  const rows = await db
    .select({
      goods_id: mhGoods.goodsId,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      cost_price: mhGoods.costPrice,
      price: mhGoods.price,
      num: mhShippingOrderGoods.num,
    })
    .from(mhShippingOrderGoods)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhShippingOrderGoods.goodsId))
    .where(and(
      eq(mhShippingOrderGoods.shippingOrderId, shippingOrderId),
      eq(mhShippingOrderGoods.status, STATUS_NORMAL),
      eq(mhShippingOrderGoods.isSend, NOT_SEND),
      eq(mhShippingOrderGoods.isReceive, NOT_RECEIVE),
      gt(mhShippingOrderGoods.num, 0),
    ))

  return handleExpressData(
    rows.map(r => ({
      goods_id: Number(r.goods_id ?? 0),
      name: r.name || '',
      cover_pic: getFullPath(r.cover_pic || '', domain),
      cost_price: Number(r.cost_price ?? 0), // 旧接口未做分→元，保持原样
      price: Number(r.price ?? 0),
      num: Number(r.num ?? 0),
    })),
    0,
  )
}

async function getOrderExpress(shippingOrderId: number, sendStatus: number, domain: string) {
  const filters = [
    eq(mhShippingOrderExpress.shippingOrderId, shippingOrderId),
    gt(mhShippingOrderExpressGoods.num, 0),
    eq(mhShippingOrderGoods.status, STATUS_NORMAL),
  ]
  if (sendStatus === 3) {
    filters.push(eq(mhShippingOrderGoods.isSend, SEND))
    filters.push(eq(mhShippingOrderGoods.isReceive, RECEIVE))
  }
  else if (sendStatus === 2) {
    filters.push(eq(mhShippingOrderGoods.isSend, SEND))
    filters.push(eq(mhShippingOrderGoods.isReceive, NOT_RECEIVE))
  }

  const rows = await db
    .select({
      express_name: mhExpress.name,
      shipping_order_express_id: mhShippingOrderExpress.shippingOrderExpressId,
      express_no: mhShippingOrderExpress.expressNo,
      send_time: mhShippingOrderExpress.createTime,
      goods_id: mhShippingOrderExpressGoods.goodsId,
      is_send: mhShippingOrderGoods.isSend,
      is_receive: mhShippingOrderGoods.isReceive,
      num: mhShippingOrderExpressGoods.num,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      cost_price: mhGoods.costPrice,
      price: mhGoods.price,
    })
    .from(mhShippingOrderExpress)
    .leftJoin(mhExpress, eq(mhExpress.expressId, mhShippingOrderExpress.expressId))
    .innerJoin(
      mhShippingOrderExpressGoods,
      eq(mhShippingOrderExpressGoods.shippingOrderExpressId, mhShippingOrderExpress.shippingOrderExpressId),
    )
    .innerJoin(
      mhShippingOrderGoods,
      eq(mhShippingOrderGoods.shippingOrderGoodsId, mhShippingOrderExpressGoods.shippingOrderGoodsId),
    )
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhShippingOrderExpressGoods.goodsId))
    .where(and(...filters))

  return handleExpressData(
    rows.map(r => ({
      express_name: r.express_name || '',
      shipping_order_express_id: Number(r.shipping_order_express_id ?? 0),
      express_no: r.express_no || '',
      send_time: formatHongKongTime(r.send_time),
      goods_id: Number(r.goods_id ?? 0),
      is_send: Number(r.is_send ?? 0),
      is_receive: Number(r.is_receive ?? 0),
      num: Number(r.num ?? 0),
      name: r.name || '',
      cover_pic: getFullPath(r.cover_pic || '', domain),
      cost_price: Number(r.cost_price ?? 0),
      price: Number(r.price ?? 0),
    })),
    1,
  )
}

// GET /user/expressOrderList — 对齐 ShippingOrderController::expressOrderList
export async function getExpressOrderList(uid: number, page: number, pageSize: number, sendStatus: number) {
  const filters = [
    eq(mhShippingOrder.isPay, IS_PAY_YES),
    eq(mhShippingOrder.isFailed, IS_FAILED_NO),
    eq(mhShippingOrderGoods.uid, uid),
    eq(mhShippingOrder.status, STATUS_NORMAL),
    eq(mhShippingOrderGoods.status, STATUS_NORMAL),
  ]
  if (sendStatus === 2) {
    filters.push(eq(mhShippingOrderGoods.isSend, SEND))
    filters.push(eq(mhShippingOrderGoods.isReceive, NOT_RECEIVE))
  }
  else if (sendStatus === 3) {
    filters.push(eq(mhShippingOrderGoods.isSend, SEND))
    filters.push(eq(mhShippingOrderGoods.isReceive, RECEIVE))
  }
  else if (sendStatus === 1) {
    filters.push(eq(mhShippingOrderGoods.isSend, NOT_SEND))
    filters.push(eq(mhShippingOrderGoods.isReceive, NOT_RECEIVE))
  }

  // 对齐 getOrderGoodsOrderIdList：按订单维度 group，再分页
  const grouped = db
    .select({
      shipping_order_id: mhShippingOrder.shippingOrderId,
      order_no: mhShippingOrder.orderNo,
      is_pay: mhShippingOrder.isPay,
      user_name: mhShippingOrder.userName,
      user_phone: mhShippingOrder.userPhone,
      user_address: mhShippingOrder.userAddress,
      create_time: mhShippingOrder.createTime,
      uid: mhUser.uid,
      code: mhUser.code,
      nickname: mhUser.nickname,
    })
    .from(mhShippingOrderGoods)
    .leftJoin(mhUser, eq(mhShippingOrderGoods.uid, mhUser.uid))
    .leftJoin(mhShippingOrder, eq(mhShippingOrderGoods.shippingOrderId, mhShippingOrder.shippingOrderId))
    .where(and(...filters))
    .groupBy(
      mhShippingOrder.shippingOrderId,
      mhShippingOrder.orderNo,
      mhShippingOrder.isPay,
      mhShippingOrder.userName,
      mhShippingOrder.userPhone,
      mhShippingOrder.userAddress,
      mhShippingOrder.createTime,
      mhUser.uid,
      mhUser.code,
      mhUser.nickname,
    )
    .as('grouped_orders')

  const [totalRow] = await db.select({ c: sql<number>`count(*)::int` }).from(grouped)
  const total = Number(totalRow?.c ?? 0)

  const listRows = await db
    .select()
    .from(grouped)
    .orderBy(desc(grouped.shipping_order_id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const domain = await getSourceDomainName()
  const list = await Promise.all(listRows.map(async (item) => {
    const shippingOrderId = Number(item.shipping_order_id ?? 0)
    const noSendGoodsList = (sendStatus === 0 || sendStatus === 1)
      ? await getOrderGoodsList(shippingOrderId, domain)
      : []
    const sendGoodsList = sendStatus !== 1
      ? await getOrderExpress(shippingOrderId, sendStatus, domain)
      : []
    return {
      shipping_order_id: shippingOrderId,
      order_no: item.order_no || '',
      is_pay: Number(item.is_pay ?? 0),
      user_name: item.user_name || '',
      user_phone: item.user_phone || '',
      user_address: item.user_address || '',
      create_time: formatHongKongTime(item.create_time),
      uid: Number(item.uid ?? 0),
      code: item.code || '',
      nickname: item.nickname || '',
      no_send_goods_list: noSendGoodsList,
      send_goods_list: sendGoodsList,
    }
  }))

  return { total, list }
}

// POST /user/confirm — 对齐 ShippingOrderController::confirm
export async function confirmReceive(uid: number, expressNo: string) {
  const expressOrders = await db
    .select({ shippingOrderExpressId: mhShippingOrderExpress.shippingOrderExpressId })
    .from(mhShippingOrderExpress)
    .where(and(
      eq(mhShippingOrderExpress.expressNo, expressNo),
      eq(mhShippingOrderExpress.status, STATUS_NORMAL),
    ))
  if (expressOrders.length === 0) throw new ShippingOrderError('收貨訂單不存在')

  const shippingOrderExpressIds = expressOrders.map(r => r.shippingOrderExpressId)
  const expressGoods = await db
    .select({ shippingOrderGoodsId: mhShippingOrderExpressGoods.shippingOrderGoodsId })
    .from(mhShippingOrderExpressGoods)
    .where(and(
      eq(mhShippingOrderExpressGoods.uid, uid),
      inArray(mhShippingOrderExpressGoods.shippingOrderExpressId, shippingOrderExpressIds),
    ))
  if (expressGoods.length === 0) throw new ShippingOrderError('收貨商品不存在')

  return withUserLock(uid, async () => {
    const orderGoodsIds = expressGoods.map(r => r.shippingOrderGoodsId)
    const orderGoods = await db
      .select({
        shippingOrderGoodsId: mhShippingOrderGoods.shippingOrderGoodsId,
        isSend: mhShippingOrderGoods.isSend,
      })
      .from(mhShippingOrderGoods)
      .where(and(
        eq(mhShippingOrderGoods.status, STATUS_NORMAL),
        inArray(mhShippingOrderGoods.shippingOrderGoodsId, orderGoodsIds),
      ))

    for (const row of orderGoods) {
      if (Number(row.isSend) !== SEND) throw new ShippingOrderError('收貨訂單狀態有誤')
    }

    const updated = await db
      .update(mhShippingOrderGoods)
      .set({ isReceive: RECEIVE })
      .where(and(
        eq(mhShippingOrderGoods.status, STATUS_NORMAL),
        inArray(mhShippingOrderGoods.shippingOrderGoodsId, orderGoodsIds),
      ))
      .returning({ shippingOrderGoodsId: mhShippingOrderGoods.shippingOrderGoodsId })

    if (updated.length === 0) throw new ShippingOrderError('收貨失敗')
    return []
  })
}
