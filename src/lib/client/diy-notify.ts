import 'server-only'
import { eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhDiyOrder, mhOrder, mhPointsLog, mhPrizeBag, mhUser } from '@/db/schema'
import { getConfigValue, isThreePartyNotarizationEnabled } from '@/lib/client/boxes'
import { DiyError, getDiyGoodsById, SOURCE_DIY } from '@/lib/client/diy'
import {
  addUserExhibitionLightupRecords,
  saveUserDayExpenditure,
  userStatistics,
} from '@/lib/client/limited-side-effects'
import { drawWithoutStock } from '@/lib/client/lottery-rand'
import { getUserThreePartyExpenditure, parseThreePartyPrizeList } from '@/lib/client/user-expenditure'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const POINTS_TYPE_ADD = 1
const BUY_DIY_POINTS_REWARD = 10 // PointsLogModel::BUY_DIY_POINTS_REWARD
const FROM_DIY_ID = 4 // OrderModel::FROM_DIY_ID

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type DiyCustomData = {
  wish_id: number
  wish_goods_id: number
  wish_probability: number
  floors_id: number
  floors_goods_id: number
  floors_probability: number
}

type DiyPrizePoolItem = {
  diy_id: number
  goods_id: number
  probability: number // 权重（对齐 PHP (int)prob * 1000）
  display_probability: number
  is_wish_goods: number
  price: number
  cost_price: number
  recovery_price: number
}

// 对齐 DiyNotification::notify
export async function notifyDiyPaid(
  tx: Tx,
  orderId: number,
  user: {
    uid: number
    nickname: string
    avatar: string
    points: number
    userIdentity: number
    code: string
  },
): Promise<true> {
  const [orderData] = await tx.select().from(mhOrder).where(eq(mhOrder.orderId, orderId)).limit(1)
  if (!orderData) throw new DiyError('訂單未找到')

  let customData: DiyCustomData | null = null
  try {
    customData = orderData.customData ? JSON.parse(orderData.customData) as DiyCustomData : null
  }
  catch {
    customData = null
  }
  if (!customData || !customData.wish_id || !customData.floors_id) {
    throw new DiyError('許願數據有誤')
  }

  // 支付回调默认 is_release=0 → 不按上架过滤（对齐 getDiyGoodsById 默认）
  const wishGoods = await getDiyGoodsById(Number(customData.wish_id))
  if (!wishGoods) throw new DiyError('心儀賞品已下架')
  const floorsGoods = await getDiyGoodsById(Number(customData.floors_id))
  if (!floorsGoods) throw new DiyError('保底賞品已下架')

  // 对齐 PHP：(int)$prob * 1000 —— 先截断再乘，0.01→权重 0
  const prizeData: DiyPrizePoolItem[] = [
    {
      diy_id: floorsGoods.diy_id,
      goods_id: floorsGoods.goods_id,
      probability: Math.trunc(Number(customData.floors_probability)) * 1000,
      display_probability: Number(customData.floors_probability),
      is_wish_goods: 0,
      price: floorsGoods.price,
      cost_price: floorsGoods.cost_price,
      recovery_price: floorsGoods.recovery_price,
    },
    {
      diy_id: wishGoods.diy_id,
      goods_id: wishGoods.goods_id,
      probability: Math.trunc(Number(customData.wish_probability)) * 1000,
      display_probability: Number(customData.wish_probability),
      is_wish_goods: 1,
      price: wishGoods.price,
      cost_price: wishGoods.cost_price,
      recovery_price: wishGoods.recovery_price,
    },
  ]

  let drawn: DiyPrizePoolItem[] = []
  if (await isThreePartyNotarizationEnabled()) {
    // 对齐旧三方公证；失败则整单失败
    const [fullUser] = await tx
      .select({
        code: mhUser.code,
        vipLevel: mhUser.vipLevel,
        nickname: mhUser.nickname,
        avatar: mhUser.avatar,
        userIdentity: mhUser.userIdentity,
      })
      .from(mhUser)
      .where(eq(mhUser.uid, orderData.uid))
      .limit(1)
    const expenditure = await getUserThreePartyExpenditure(orderData.uid)
    const res = await fetch('https://lemon-tw.mystixo.com/api/v1/diy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: {
          code: user.code || fullUser?.code || '',
          nickname: user.nickname || fullUser?.nickname || '',
          avatar: user.avatar || fullUser?.avatar || '',
          vip_level: Number(fullUser?.vipLevel ?? 0),
          user_identity: Number(user.userIdentity ?? fullUser?.userIdentity ?? 0),
          total_recharge: expenditure.total_recharge,
          day_profit: expenditure.day_profit,
          total_profit: expenditure.total_profit,
        },
        num: orderData.num,
        prize_data: prizeData,
      }),
    })
    if (!res.ok) throw new DiyError('三方請求失敗')
    const arr = parseThreePartyPrizeList(await res.json(), orderData.num)
    if (!arr) throw new DiyError('三方請求失敗')
    drawn = arr as DiyPrizePoolItem[]
  }
  else {
    drawn = drawWithoutStock(prizeData, orderData.num)
  }

  if (drawn.length === 0) throw new DiyError('未獲得許願賞品')

  const now = getHongKongNow()
  let drawPrice = 0
  const diyOrderRows: Array<typeof mhDiyOrder.$inferInsert> = []
  const bagRows: Array<typeof mhPrizeBag.$inferInsert> = []
  const bagGoodsIds: number[] = []

  for (const prize of drawn) {
    diyOrderRows.push({
      orderId: orderData.orderId,
      uid: orderData.uid,
      nickname: user.nickname,
      avatar: user.avatar,
      diyId: prize.diy_id,
      goodsId: prize.goods_id,
      isWishGoods: prize.is_wish_goods,
      probability: Number(prize.display_probability),
      createTime: now,
    })
    drawPrice += prize.price
    bagRows.push({
      uid: orderData.uid,
      orderId: orderData.orderId,
      goodsId: prize.goods_id,
      price: prize.price,
      costPrice: prize.cost_price,
      recoveryPrice: prize.recovery_price,
      sourceId: SOURCE_DIY,
      createTime: now,
    })
    bagGoodsIds.push(prize.goods_id)
  }

  await tx.insert(mhDiyOrder).values(diyOrderRows)
  await tx.insert(mhPrizeBag).values(bagRows)

  if (orderData.integral > 0 || orderData.boxCoin > 0) {
    const vipIntegralRatio = Number(await getConfigValue('vip_integral_ratio', '0'))
    if (vipIntegralRatio > 0) {
      const points = orderData.integral > 0 ? orderData.integral : orderData.boxCoin
      const rewardPoints = Math.trunc((points * vipIntegralRatio) / 100)
      if (rewardPoints > 0) {
        const before = user.points
        await tx
          .update(mhUser)
          .set({ points: sql`${mhUser.points} + ${rewardPoints}` })
          .where(eq(mhUser.uid, orderData.uid))
        await tx.insert(mhPointsLog).values({
          uid: orderData.uid,
          type: POINTS_TYPE_ADD,
          before,
          num: rewardPoints,
          after: before + rewardPoints,
          introduce: '購買DIY積分獎勵',
          sourceId: BUY_DIY_POINTS_REWARD,
          createTime: now,
        })
        user.points = before + rewardPoints
      }
    }
  }

  if (orderData.price > 0) {
    const vipCashRatio = Number(await getConfigValue('vip_cash_ratio', '0'))
    if (vipCashRatio > 0) {
      const rewardPoints = Math.trunc((orderData.price * vipCashRatio) / 100)
      if (rewardPoints > 0) {
        const before = user.points
        await tx
          .update(mhUser)
          .set({ points: sql`${mhUser.points} + ${rewardPoints}` })
          .where(eq(mhUser.uid, orderData.uid))
        await tx.insert(mhPointsLog).values({
          uid: orderData.uid,
          type: POINTS_TYPE_ADD,
          before,
          num: rewardPoints,
          after: before + rewardPoints,
          introduce: '購買DIY積分獎勵',
          sourceId: BUY_DIY_POINTS_REWARD,
          createTime: now,
        })
        user.points = before + rewardPoints
      }
    }
  }

  const totalCostPrice = bagRows.reduce((sum, r) => sum + Number(r.costPrice ?? 0), 0)
  await saveUserDayExpenditure(
    tx,
    orderData.uid,
    Number(orderData.realPrice),
    Number(orderData.payMode),
    FROM_DIY_ID,
    totalCostPrice,
  )
  await userStatistics(tx, {
    uid: orderData.uid,
    sourceId: orderData.sourceId,
    integral: orderData.integral,
    num: orderData.num,
    price: orderData.price,
  }, {})
  await addUserExhibitionLightupRecords(tx, [...new Set(bagGoodsIds)], orderData.uid)

  const redis = getRedis()
  const channel = buildRedisKey('asyncHelper')
  if (Number(user.userIdentity) === 0) {
    await redis.publish(channel, JSON.stringify({
      route: 'Asyn\\AlarmAysn',
      params: { action: 'diy', masterId: orderData.orderId },
    }))
  }
  await redis.publish(channel, JSON.stringify({
    route: 'Asyn\\BadgeAsyn',
    params: { action: 'badge', postData: { order_id: orderId, draw_price: drawPrice } },
  }))

  return true
}
