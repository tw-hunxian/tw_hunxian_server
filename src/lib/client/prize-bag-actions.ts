import 'server-only'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhGameCoinLog,
  mhGoods,
  mhIntegralLog,
  mhPrizeBag,
  mhShippingOrder,
  mhShippingOrderGoods,
  mhUser,
} from '@/db/schema'
import { getAddressById, getDefaultAddress } from '@/lib/client/address'
import { getConfigValue } from '@/lib/client/boxes'
import { yuanToFen } from '@/lib/client/format'
import {
  ACTION_STATUS_LOCK,
  ACTION_STATUS_NORMAL,
} from '@/lib/client/prize-bag'
import {
  getHongKongNow,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

export const ACTION_STATUS_CLOUD_SEND = 2
export const ACTION_STATUS_SEND = 4

const INTEGRAL_TYPE_ADD = 1
const INTEGRAL_REFUND_GOODS = 7 // IntegralLogModel::REFUND_GOODS
const GAME_COIN_REFUND_GOODS = 2 // GameCoinLogModel::REFUND_GOODS
const COIN_TYPE_PLATFORM = 1
const COIN_TYPE_GAME = 4
const STATUS_NORMAL = 0

export class PrizeBagActionError extends Error {
  constructor(message: string, public code = 1) {
    super(message)
    this.name = 'PrizeBagActionError'
  }
}

export type GoodsNumItem = { goods_id: number, num: number }

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

async function withUserLock<T>(uid: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (!locked) throw new PrizeBagActionError('操作過於頻繁,請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
}

export function parseGoodsData(raw: unknown): GoodsNumItem[] {
  let parsed: unknown = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    }
    catch {
      throw new PrizeBagActionError('賞品參數錯誤')
    }
  }
  if (!Array.isArray(parsed) || parsed.length === 0) throw new PrizeBagActionError('賞品參數錯誤')
  const list: GoodsNumItem[] = []
  for (const item of parsed) {
    const goodsId = Number((item as { goods_id?: number }).goods_id ?? 0)
    const num = Number((item as { num?: number }).num ?? 0)
    if (!Number.isInteger(goodsId) || goodsId < 1) throw new PrizeBagActionError('賞品參數錯誤')
    if (!Number.isInteger(num) || num < 1) throw new PrizeBagActionError('數量參數錯誤')
    list.push({ goods_id: goodsId, num })
  }
  return list
}

async function generateShippingOrderNo(prefix: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const m = toHongKongTimestamp(new Date()).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/)
    const stamp = m ? `${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}${m[6]}` : String(Date.now())
    const rand = String(Math.floor(Math.random() * 900000) + 100000)
    const orderNo = `${prefix}${stamp}${rand}`
    const [exist] = await db
      .select({ id: mhShippingOrder.shippingOrderId })
      .from(mhShippingOrder)
      .where(eq(mhShippingOrder.orderNo, orderNo))
      .limit(1)
    if (!exist) return orderNo
  }
  throw new PrizeBagActionError('建立訂單失敗')
}

// POST /prizeBag/lock — action 1移入 2移出
export async function lockPrizeBag(uid: number, action: number, goodsData: GoodsNumItem[]) {
  return withUserLock(uid, async () => {
    const whereStatus = action === 1 ? ACTION_STATUS_NORMAL : ACTION_STATUS_LOCK
    const updateStatus = action === 1 ? ACTION_STATUS_LOCK : ACTION_STATUS_NORMAL
    const now = getHongKongNow()

    await db.transaction(async (tx) => {
      for (const val of goodsData) {
        const rows = await tx
          .select({ id: mhPrizeBag.prizeBagId })
          .from(mhPrizeBag)
          .where(and(
            eq(mhPrizeBag.uid, uid),
            eq(mhPrizeBag.goodsId, val.goods_id),
            eq(mhPrizeBag.actionStatus, whereStatus),
          ))
          .limit(val.num)
          .for('update')
        if (rows.length !== val.num) throw new PrizeBagActionError('賞袋更新失敗')

        const updated = await tx
          .update(mhPrizeBag)
          .set({ actionStatus: updateStatus, actionTime: now })
          .where(inArray(mhPrizeBag.prizeBagId, rows.map(r => r.id)))
          .returning({ id: mhPrizeBag.prizeBagId })
        if (updated.length !== val.num) throw new PrizeBagActionError('賞袋更新失敗')
      }
    })
    return null
  })
}

// POST /prizeBag/cloudSend
export async function cloudSendPrizeBag(uid: number, goodsData: GoodsNumItem[], coinType: number) {
  const decomposeSwitch = Number(await getConfigValue('decompose_switch', '0'))
  if (!decomposeSwitch) throw new PrizeBagActionError('系統錯誤[800001]')

  const [userVip] = await db
    .select({ vipLevel: mhUser.vipLevel })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  const vipChangeValue = Number(await getConfigValue('vip_change_value', '0'))
  if (vipChangeValue > Number(userVip?.vipLevel ?? 0)) {
    throw new PrizeBagActionError('系統錯誤[800002]')
  }

  if (coinType !== COIN_TYPE_PLATFORM && coinType !== COIN_TYPE_GAME) {
    throw new PrizeBagActionError('幣種參數錯誤')
  }

  return withUserLock(uid, async () => {
    const now = getHongKongNow()
    try {
      await db.transaction(async (tx) => {
        let recoveryPrice = 0
        for (const val of goodsData) {
          // 先锁赏袋行（不对 goods 做 FOR UPDATE，避免 PG LEFT JOIN 限制）
          const rows = await tx
            .select({ id: mhPrizeBag.prizeBagId })
            .from(mhPrizeBag)
            .where(and(
              eq(mhPrizeBag.uid, uid),
              eq(mhPrizeBag.goodsId, val.goods_id),
              eq(mhPrizeBag.actionStatus, ACTION_STATUS_NORMAL),
            ))
            .limit(val.num)
            .for('update')
          if (rows.length !== val.num) throw new PrizeBagActionError('數量不足')

          const [goods] = await tx
            .select({ recoveryPrice: mhGoods.recoveryPrice })
            .from(mhGoods)
            .where(eq(mhGoods.goodsId, val.goods_id))
            .limit(1)
          recoveryPrice += Number(goods?.recoveryPrice ?? 0) * val.num

          const updated = await tx
            .update(mhPrizeBag)
            .set({ actionStatus: ACTION_STATUS_CLOUD_SEND, actionTime: now })
            .where(inArray(mhPrizeBag.prizeBagId, rows.map(r => r.id)))
            .returning({ id: mhPrizeBag.prizeBagId })
          if (updated.length !== val.num) throw new PrizeBagActionError('賞袋更新失敗')
        }

        if (recoveryPrice <= 0) return

        const [user] = await tx
          .select({
            integral: mhUser.integral,
            gameCoin: mhUser.gameCoin,
          })
          .from(mhUser)
          .where(eq(mhUser.uid, uid))
          .limit(1)
        if (!user) throw new PrizeBagActionError('用戶不存在')

        if (coinType === COIN_TYPE_PLATFORM) {
          const before = Number(user.integral)
          const res = await tx
            .update(mhUser)
            .set({ integral: sql`${mhUser.integral} + ${recoveryPrice}` })
            .where(and(eq(mhUser.uid, uid), eq(mhUser.integral, before)))
            .returning({ uid: mhUser.uid })
          if (res.length === 0) throw new PrizeBagActionError('餘額更新失敗')
          await tx.insert(mhIntegralLog).values({
            uid,
            type: INTEGRAL_TYPE_ADD,
            before,
            num: recoveryPrice,
            after: before + recoveryPrice,
            introduce: '',
            sourceId: INTEGRAL_REFUND_GOODS,
            createTime: now,
          })
        }
        else {
          const before = Number(user.gameCoin)
          const res = await tx
            .update(mhUser)
            .set({ gameCoin: sql`${mhUser.gameCoin} + ${recoveryPrice}` })
            .where(and(eq(mhUser.uid, uid), eq(mhUser.gameCoin, before)))
            .returning({ uid: mhUser.uid })
          if (res.length === 0) throw new PrizeBagActionError('餘額更新失敗')
          await tx.insert(mhGameCoinLog).values({
            uid,
            type: INTEGRAL_TYPE_ADD,
            before,
            num: recoveryPrice,
            after: before + recoveryPrice,
            introduce: '',
            sourceId: GAME_COIN_REFUND_GOODS,
            createTime: now,
          })
        }
      })
    }
    catch (error) {
      if (error instanceof PrizeBagActionError) throw error
      console.error('[prizeBag/cloudSend]', error)
      throw new PrizeBagActionError('系統繁忙,請稍後重試')
    }
    return null
  })
}

function calcFreightYuan(totalNum: number, totalRecoveryFen: number, cfg: {
  freeFreightType: number
  freeFreightValue: number
  freightPriceYuan: number
}) {
  let freight = cfg.freightPriceYuan
  if (cfg.freeFreightType === 0 && totalNum >= cfg.freeFreightValue) freight = 0
  else if (cfg.freeFreightType === 1 && totalRecoveryFen >= yuanToFen(cfg.freeFreightValue)) freight = 0
  return freight
}

async function loadFreightConfig() {
  return {
    freeFreightType: Number(await getConfigValue('free_freight_type', '0')),
    freeFreightValue: Number(await getConfigValue('free_freight_value', '3')),
    freightPriceYuan: Number(await getConfigValue('freight_price', '15')),
  }
}

// POST /prizeBag/expressPreview — freight_price 为元（与旧版一致，不转分）
export async function expressPreviewPrizeBag(uid: number, goodsData: GoodsNumItem[]) {
  let defaultAddress = await getDefaultAddress(uid, true)
  if (!defaultAddress) defaultAddress = await getDefaultAddress(uid, false)

  let totalNum = 0
  let totalRecoveryPrice = 0
  for (const item of goodsData) {
    const [goods] = await db
      .select({ recoveryPrice: mhGoods.recoveryPrice, isPresale: mhGoods.isPresale })
      .from(mhGoods)
      .where(eq(mhGoods.goodsId, item.goods_id))
      .limit(1)
    if (!goods || Number(goods.isPresale ?? 0) > 0) {
      throw new PrizeBagActionError('預售賞品暫不支持發貨')
    }
    totalRecoveryPrice += Number(goods.recoveryPrice) * item.num
    totalNum += item.num
  }

  const cfg = await loadFreightConfig()
  const freightPrice = calcFreightYuan(totalNum, totalRecoveryPrice, cfg)

  return {
    default_address: defaultAddress
      ? {
          ...defaultAddress,
          province_id: 0,
          province: '',
        }
      : null,
    freight_price: freightPrice,
    // 给 FREIGHT 弹层复用
    name: '運費',
    cover_pic: '',
    price: freightPrice,
    num: 1,
    total_price: freightPrice,
    discounts_rate: 0,
    free_lottery_num: 0,
    user_integral: 0,
    user_box_coin: 0,
  }
}

async function notifyShippingPaid(tx: Tx, shippingOrderId: number) {
  const goodsRows = await tx
    .select()
    .from(mhShippingOrderGoods)
    .where(eq(mhShippingOrderGoods.shippingOrderId, shippingOrderId))
  const now = getHongKongNow()
  for (const shipping of goodsRows) {
    const rows = await tx
      .select({ id: mhPrizeBag.prizeBagId })
      .from(mhPrizeBag)
      .where(and(
        eq(mhPrizeBag.uid, shipping.uid),
        eq(mhPrizeBag.goodsId, shipping.goodsId),
        eq(mhPrizeBag.actionStatus, ACTION_STATUS_NORMAL),
      ))
      .limit(shipping.num)
      .for('update')
    if (rows.length !== shipping.num) {
      throw new PrizeBagActionError('賞袋發貨商品數量不足')
    }
    const updated = await tx
      .update(mhPrizeBag)
      .set({ actionStatus: ACTION_STATUS_SEND, actionTime: now })
      .where(inArray(mhPrizeBag.prizeBagId, rows.map(r => r.id)))
      .returning({ id: mhPrizeBag.prizeBagId })
    if (updated.length !== shipping.num) {
      throw new PrizeBagActionError('賞袋發貨商品數量不足')
    }
  }
}

// POST /prizeBag/express — 本批仅 0 运费；有运费拒现金
export async function expressPrizeBag(uid: number, goodsData: GoodsNumItem[], addressId: number, payChannel = '') {
  let totalNum = 0
  let totalRecoveryPrice = 0
  const orderGoods: Array<{ uid: number, goodsId: number, num: number }> = []

  for (const item of goodsData) {
    const [goods] = await db
      .select({ recoveryPrice: mhGoods.recoveryPrice, isPresale: mhGoods.isPresale })
      .from(mhGoods)
      .where(eq(mhGoods.goodsId, item.goods_id))
      .limit(1)
    if (!goods || Number(goods.isPresale ?? 0) > 0) {
      throw new PrizeBagActionError('預售賞品暫不支持發貨')
    }
    totalRecoveryPrice += Number(goods.recoveryPrice) * item.num
    totalNum += item.num
    orderGoods.push({ uid, goodsId: item.goods_id, num: item.num })
  }

  const address = await getAddressById(uid, addressId)
  if (!address) throw new PrizeBagActionError('請先確認收貨地址')

  const cfg = await loadFreightConfig()
  let price = yuanToFen(cfg.freightPriceYuan)
  let totalPrice = price
  if (cfg.freeFreightType === 0 && totalNum >= cfg.freeFreightValue) {
    totalPrice = 0
    price = 0
  }
  else if (cfg.freeFreightType === 1 && totalRecoveryPrice >= yuanToFen(cfg.freeFreightValue)) {
    totalPrice = 0
    price = 0
  }

  // 有运费需现金 PayFactory，本批未迁
  if (price > 0) {
    throw new PrizeBagActionError('現金支付尚未接入')
  }

  return withUserLock(uid, async () => {
    const now = getHongKongNow()
    const orderNo = await generateShippingOrderNo('Y')
    try {
      return await db.transaction(async (tx) => {
        const [order] = await tx.insert(mhShippingOrder).values({
          uid,
          orderNo,
          isPay: 0,
          payChannel: payChannel || '',
          totalPrice,
          price,
          integral: 0,
          invoiceType: 0,
          invoiceValue: '',
          userName: address.username,
          userPhone: address.phone,
          userAddress: `${address.city}${address.district}${address.detail}`,
          createTime: now,
          status: STATUS_NORMAL,
        }).returning({
          shippingOrderId: mhShippingOrder.shippingOrderId,
          isPay: mhShippingOrder.isPay,
        })
        if (!order) throw new PrizeBagActionError('訂單保存失敗')

        await tx.insert(mhShippingOrderGoods).values(
          orderGoods.map(g => ({
            uid: g.uid,
            shippingOrderId: order.shippingOrderId,
            goodsId: g.goodsId,
            num: g.num,
            createTime: now,
            status: STATUS_NORMAL,
          })),
        )

        // 0 运费：标记已付并扣赏袋
        const paid = await tx
          .update(mhShippingOrder)
          .set({ isPay: 1, payTime: now })
          .where(eq(mhShippingOrder.shippingOrderId, order.shippingOrderId))
          .returning({ id: mhShippingOrder.shippingOrderId })
        if (paid.length === 0) throw new PrizeBagActionError('訂單更新失敗')

        await notifyShippingPaid(tx, order.shippingOrderId)

        return {
          shipping_order_id: order.shippingOrderId,
          order_id: order.shippingOrderId, // 预览弹层统一字段
          is_pay: 1,
          pay_channel: payChannel || '',
          pay_data: {},
        }
      })
    }
    catch (error) {
      if (error instanceof PrizeBagActionError) throw error
      console.error('[prizeBag/express]', error)
      throw new PrizeBagActionError('系統繁忙,請稍後重試')
    }
  })
}

// GET /prizeBag/expressPayDetail
export async function getExpressPayDetail(uid: number, shippingOrderId: number) {
  const [row] = await db
    .select({
      shippingOrderId: mhShippingOrder.shippingOrderId,
      orderNo: mhShippingOrder.orderNo,
      isPay: mhShippingOrder.isPay,
      payTime: mhShippingOrder.payTime,
      price: mhShippingOrder.price,
      integral: mhShippingOrder.integral,
    })
    .from(mhShippingOrder)
    .where(and(
      eq(mhShippingOrder.shippingOrderId, shippingOrderId),
      eq(mhShippingOrder.uid, uid),
    ))
    .limit(1)
  if (!row) throw new PrizeBagActionError('訂單不存在')
  return {
    shipping_order_id: row.shippingOrderId,
    order_no: row.orderNo,
    is_pay: row.isPay,
    pay_time: row.payTime,
    price: row.price,
    integral: row.integral,
  }
}
