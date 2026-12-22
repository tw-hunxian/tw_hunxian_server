import 'server-only'
import { eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhOrder, mhPointsLog, mhTouchGame, mhUser } from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import {
  saveUserDayExpenditure,
  userStatistics,
} from '@/lib/client/limited-side-effects'
import { TouchError } from '@/lib/client/touch'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const FROM_TOUCH_ID = 9 // OrderModel::FROM_TOUCH_ID
const POINTS_TYPE_ADD = 1
const BUY_TOUCH_POINTS_REWARD = 9 // PointsLogModel::BUY_TOUCH_POINTS_REWARD

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// 对齐 TouchNotification::notify：建局 + VIP 积分 + 日消费/统计 + 券告警/徽章
export async function notifyTouchPaid(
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
  if (!orderData) throw new TouchError('訂單未找到')

  const now = getHongKongNow()
  const [game] = await tx
    .insert(mhTouchGame)
    .values({
      uid: orderData.uid,
      orderId: orderData.orderId,
      touchId: orderData.masterId,
      wishDigit: 0,
      touchNum: 0,
      cardNum: 0,
      isEnd: 0,
      createTime: now,
    })
    .returning({ id: mhTouchGame.touchGameId })
  if (!game) throw new TouchError('儲存遊戲失敗')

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
          introduce: '購買對對碰積分獎勵',
          sourceId: BUY_TOUCH_POINTS_REWARD,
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
          introduce: '購買對對碰積分獎勵',
          sourceId: BUY_TOUCH_POINTS_REWARD,
          createTime: now,
        })
      }
    }
  }

  await saveUserDayExpenditure(
    tx,
    orderData.uid,
    Number(orderData.realPrice),
    Number(orderData.payMode),
    FROM_TOUCH_ID,
  )
  await userStatistics(tx, {
    uid: orderData.uid,
    sourceId: orderData.sourceId,
    integral: orderData.integral,
    num: orderData.num,
    price: orderData.price,
  }, {})

  // 对齐 PHP：仅 coupon 告警 + badge（下单时无 loss）
  const redis = getRedis()
  const channel = buildRedisKey('asyncHelper')
  if (Number(user.userIdentity) === 0 && Number(orderData.userCouponId) > 0) {
    await redis.publish(channel, JSON.stringify({
      route: 'Asyn\\AlarmAysn',
      params: { action: 'coupon', masterId: orderData.uid },
    }))
  }
  await redis.publish(channel, JSON.stringify({
    route: 'Asyn\\BadgeAsyn',
    params: { action: 'badge', postData: { order_id: orderId, draw_price: 0 } },
  }))

  return true
}
