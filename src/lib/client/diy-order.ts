import 'server-only'
import { and, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoxCoinLog,
  mhIntegralLog,
  mhOrder,
  mhUser,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import {
  DiyError,
  getDiyGoodsById,
  getUserDiyMaxConsumeFen,
  SOURCE_DIY,
} from '@/lib/client/diy'
import { notifyDiyPaid } from '@/lib/client/diy-notify'
import { fenToYuan, getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'
import { getHongKongNow, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const IS_RELEASE_SHOW = 1
const STATUS_NORMAL = 0
const PAY_MODE_INTEGRAL = 1
const PAY_MODE_BOX_COIN = 3
const IS_PAY_YES = 1
const IS_PAY_NO = 0
const INTEGRAL_TYPE_SUB = 2
const BUY_DIY_SUB_INTEGRAL = 3 // IntegralLogModel::BUY_DIY_SUB
const BUY_DIY_SUB_BOXCOIN = 4 // BoxCoinLogModel::BUY_DIY_SUB

export type DiyPreviewParams = {
  wishId: number
  floorsId: number
  wishProbability: number
  computePrice: number
  num: number
  action?: number // 0概率→金额 1金额→概率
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
  throw new DiyError('建立訂單失敗')
}

// 对齐 preview/submit 共用计价校验；floorMinFen：preview=100 / submit=3000
async function computeDiyPrice(params: DiyPreviewParams, floorMinFen: number) {
  const diyProfitRate = Number(await getConfigValue('diy_profit_rate', '0'))
  if (!(diyProfitRate > 0)) throw new DiyError('DIY未開啟')

  const wishGoods = await getDiyGoodsById(params.wishId, STATUS_NORMAL, IS_RELEASE_SHOW)
  if (!wishGoods) throw new DiyError('心儀賞品未上架')

  const floorsGoods = await getDiyGoodsById(params.floorsId, STATUS_NORMAL, IS_RELEASE_SHOW)
  if (!floorsGoods || floorsGoods.cost_price < floorMinFen) {
    throw new DiyError('保底賞品未上架')
  }
  if (floorsGoods.cost_price >= wishGoods.cost_price) {
    throw new DiyError('保底價格須低於心儀價格')
  }

  const wishCostPrice = fenToYuan(wishGoods.cost_price)
  const floorsCostPrice = fenToYuan(floorsGoods.cost_price)
  const wishProbability = Number(params.wishProbability)
  const computePrice = Number(params.computePrice)
  const action = Number(params.action ?? 0)

  const minPrice = Math.round(
    (100 + diyProfitRate) / 100 * ((wishCostPrice * 0.01 + floorsCostPrice * 99.99) / 100),
  )
  if (computePrice < minPrice) throw new DiyError(`開箱金額不能低於${minPrice}`)
  const maxPrice = Math.round(
    (100 + diyProfitRate) / 100 * ((wishCostPrice * 80 + floorsCostPrice * 20) / 100),
  )
  if (computePrice > maxPrice) throw new DiyError(`開箱金額不能高於${maxPrice}`)

  let myComputePrice = computePrice
  let floorsProbability = 100 - wishProbability
  if (action === 1) {
    const myComputeProbability = Number((
      ((computePrice / (1 + (diyProfitRate / 100))) - floorsCostPrice)
      / (wishCostPrice - floorsCostPrice)
      * 100
    ).toFixed(2))
    // 对齐 PHP != 严格等值校验
    if (myComputeProbability != wishProbability) throw new DiyError('系統錯誤')
    floorsProbability = 100 - wishProbability
    myComputePrice = computePrice
  }
  else {
    floorsProbability = 100 - wishProbability
    myComputePrice = Math.round(
      (100 + diyProfitRate) / 100
      * ((wishCostPrice * wishProbability + floorsCostPrice * (100 - wishProbability)) / 100),
    )
    if (myComputePrice != computePrice) throw new DiyError('系統錯誤')
  }

  return {
    wishGoods,
    floorsGoods,
    myComputePrice,
    floorsProbability,
    wishProbability,
    diyProfitRate,
  }
}

// 对齐 DiyController::preview
export async function previewDiyBuy(uid: number, params: DiyPreviewParams) {
  const num = Number(params.num)
  if (!Number.isInteger(num) || num < 1 || num > 30) throw new DiyError('數量參數錯誤')
  if (!(params.wishProbability >= 0.01 && params.wishProbability <= 80)) {
    throw new DiyError('概率參數錯誤')
  }

  const diyMaxConsume = await getUserDiyMaxConsumeFen(uid)
  const computed = await computeDiyPrice(params, 100) // preview 保底 ≥100 分
  if (diyMaxConsume > 0 && computed.wishGoods.cost_price > diyMaxConsume) {
    throw new DiyError('VIP等級不足')
  }

  const myComputePriceFen = yuanToFen(computed.myComputePrice)
  if (myComputePriceFen <= computed.floorsGoods.cost_price) throw new DiyError('系統錯誤')

  const [user] = await db
    .select({ integral: mhUser.integral, boxCoin: mhUser.boxCoin })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user) throw new DiyError('用戶不存在')

  const domain = await getSourceDomainName()
  return {
    name: computed.wishGoods.name,
    cover_pic: getFullPath(computed.wishGoods.cover_pic, domain),
    price: computed.myComputePrice,
    num,
    total_price: computed.myComputePrice * num,
    user_integral: fenToYuan(user.integral),
    user_box_coin: fenToYuan(user.boxCoin),
    discounts_rate: 0,
    free_lottery_num: 0,
  }
}

// 对齐 DiyController::submit（本批不含现金 PayFactory，仅平台币/盲盒币）
export async function submitDiyBuy(
  uid: number,
  params: DiyPreviewParams & { isIntegral: number },
) {
  const num = Number(params.num)
  const isIntegral = Number(params.isIntegral)
  if (!Number.isInteger(num) || num < 1 || num > 30) throw new DiyError('數量參數錯誤')
  if (!(params.wishProbability >= 0.01 && params.wishProbability <= 80)) {
    throw new DiyError('概率參數錯誤')
  }
  if (![1, 2].includes(isIntegral)) throw new DiyError('暫不支援該支付方式')

  if (isIntegral === 2) {
    const boxCoinSwitch = Number(await getConfigValue('box_coin_switch', '0'))
    if (boxCoinSwitch === 0) {
      const boxCoinName = await getConfigValue('platform_box_coin', '盲盒幣')
      throw new DiyError(`${boxCoinName}未開啟`)
    }
  }

  const diyMaxConsume = await getUserDiyMaxConsumeFen(uid)
  const computed = await computeDiyPrice(params, 3000) // submit 保底 ≥3000 分
  if (diyMaxConsume > 0 && computed.wishGoods.cost_price > diyMaxConsume) {
    throw new DiyError('VIP等級不足')
  }

  const unitFen = yuanToFen(computed.myComputePrice)
  if (unitFen <= computed.floorsGoods.cost_price) throw new DiyError('系統錯誤')

  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (locked !== 'OK') throw new DiyError('操作過於頻繁')

  try {
    const [user] = await db
      .select({
        uid: mhUser.uid,
        nickname: mhUser.nickname,
        avatar: mhUser.avatar,
        userIdentity: mhUser.userIdentity,
        vipLevel: mhUser.vipLevel,
        integral: mhUser.integral,
        boxCoin: mhUser.boxCoin,
        points: mhUser.points,
        code: mhUser.code,
      })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user) throw new DiyError('用戶不存在')

    let deIntegral = 0
    let deBoxCoin = 0
    let payMode = PAY_MODE_INTEGRAL
    const originalPrice = unitFen * num
    const realPrice = originalPrice
    let payPrice = realPrice

    if (realPrice > 0 && isIntegral === 1) {
      if (user.integral < realPrice) throw new DiyError('平台幣不足')
      payPrice = 0
      deIntegral = realPrice
    }
    else if (realPrice > 0 && isIntegral === 2) {
      payMode = PAY_MODE_BOX_COIN
      if (user.boxCoin < realPrice) throw new DiyError('盲盒幣不足')
      payPrice = 0
      deBoxCoin = realPrice
    }

    const now = getHongKongNow()
    const orderNo = await generateOrderNo('D')
    const customData = JSON.stringify({
      wish_id: params.wishId,
      wish_goods_id: computed.wishGoods.goods_id,
      wish_probability: computed.wishProbability,
      floors_id: params.floorsId,
      floors_goods_id: computed.floorsGoods.goods_id,
      floors_probability: computed.floorsProbability,
    })

    const orderId = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(mhOrder)
        .values({
          orderNo,
          uid,
          sourceId: SOURCE_DIY,
          sonSourceId: 0,
          masterId: computed.wishGoods.diy_id,
          sonId: 0,
          num,
          originalPrice,
          price: payPrice,
          realPrice,
          integral: deIntegral,
          boxCoin: deBoxCoin,
          userCouponId: 0,
          couponPrice: 0,
          snapDiscountsRate: 0,
          payMode,
          payChannel: '',
          isPay: IS_PAY_NO,
          customData,
          createTime: now,
          updateTime: now,
        })
        .returning({ orderId: mhOrder.orderId })
      const oid = order!.orderId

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
          if (!updated[0]) throw new DiyError('平台幣不足')
          await tx.insert(mhIntegralLog).values({
            uid,
            type: INTEGRAL_TYPE_SUB,
            before,
            num: deIntegral,
            after: before - deIntegral,
            introduce: '購買DIY抵扣',
            sourceId: BUY_DIY_SUB_INTEGRAL,
            createTime: now,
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
          if (!updated[0]) throw new DiyError('盲盒幣不足')
          await tx.insert(mhBoxCoinLog).values({
            uid,
            type: INTEGRAL_TYPE_SUB,
            before,
            num: deBoxCoin,
            after: before - deBoxCoin,
            introduce: '購買DIY抵扣',
            sourceId: BUY_DIY_SUB_BOXCOIN,
            createTime: now,
          })
        }

        await notifyDiyPaid(tx, oid, {
          uid: user.uid,
          nickname: user.nickname || '',
          avatar: user.avatar || '',
          points: user.points,
          userIdentity: user.userIdentity,
          code: user.code || '',
        })
      }

      return oid
    })

    return {
      order_id: orderId,
      is_pay: 1,
      pay_channel: '',
      pay_data: {},
    }
  }
  finally {
    await redis.del(lockKey)
  }
}
