import 'server-only'
import { and, desc, eq, like, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser, mhUserRechargeOrder } from '@/db/schema'
import { fenToYuan } from '@/lib/client/format'

// USDT 下单前缀：UserRechargeOptionsController 中 'J' + strtoupper(substr('usdt',0,1)) => 'JU'
const USDT_ORDER_PREFIX = 'JU%'

function formatHongKongTime(date: Date | string | null | undefined): string {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00'
  const h = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')} ${h}:${get('minute')}:${get('second')}`
}

// POST /user/getUsdtUnpaidJuOrders — 旧 PHP 无此路由；按前端契约 + JU 订单号前缀反推
export async function listUsdtJuOrders(uid: number, page: number, pageSize: number) {
  const where = and(
    eq(mhUserRechargeOrder.uid, uid),
    like(mhUserRechargeOrder.orderNo, USDT_ORDER_PREFIX),
  )

  const [countRow] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(mhUserRechargeOrder)
    .where(where)
  const total = Number(countRow?.c ?? 0)

  const rows = await db
    .select({
      userRechargeOrderId: mhUserRechargeOrder.userRechargeOrderId,
      uid: mhUserRechargeOrder.uid,
      orderNo: mhUserRechargeOrder.orderNo,
      tradeNo: mhUserRechargeOrder.tradeNo,
      price: mhUserRechargeOrder.price,
      isPay: mhUserRechargeOrder.isPay,
      payTime: mhUserRechargeOrder.payTime,
      createTime: mhUserRechargeOrder.createTime,
      code: mhUser.code,
      nickname: mhUser.nickname,
    })
    .from(mhUserRechargeOrder)
    .leftJoin(mhUser, eq(mhUser.uid, mhUserRechargeOrder.uid))
    .where(where)
    .orderBy(desc(mhUserRechargeOrder.userRechargeOrderId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  const list = rows.map(row => ({
    user_recharge_order_id: row.userRechargeOrderId,
    uid: row.uid,
    order_no: row.orderNo,
    trade_no: row.tradeNo || '',
    price: fenToYuan(row.price),
    is_pay: row.isPay,
    create_time: formatHongKongTime(row.createTime),
    pay_time: row.payTime ? formatHongKongTime(row.payTime) : undefined,
    code: row.code || '',
    nickname: row.nickname || '',
  }))

  return { list, total, page, page_size: pageSize }
}

// POST /user/checkUserPayStatus — 对齐 UserController::checkUserPayStatus（忽略 hash）
export async function checkUserPayStatus(uid: number, orderId: string) {
  const isNumeric = /^\d+$/.test(orderId)
  const [order] = await db
    .select({ isPay: mhUserRechargeOrder.isPay })
    .from(mhUserRechargeOrder)
    .where(and(
      eq(mhUserRechargeOrder.uid, uid),
      isNumeric
        ? eq(mhUserRechargeOrder.userRechargeOrderId, Number(orderId))
        : eq(mhUserRechargeOrder.orderNo, orderId),
    ))
    .limit(1)

  if (!order) return { is_pay: 0 }
  return { is_pay: Number(order.isPay) }
}
