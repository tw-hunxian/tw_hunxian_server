import 'server-only'
import { and, asc, desc, eq, gt, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoutique,
  mhGoods,
  mhOrder,
  mhPointsLog,
  mhPrizeBag,
  mhStagesBarrier,
  mhStagesBarrierPrize,
  mhStagesBarrierTickets,
  mhStagesOrder,
  mhStagesTicketLog,
  mhUser,
} from '@/db/schema'
import { getConfigValue, isThreePartyNotarizationEnabled } from '@/lib/client/boxes'
import { sendStagesBoxActivityReward } from '@/lib/client/box-activity-reward'
import {
  addUserExhibitionLightupRecords,
  publishLimitedNotifySideEffects,
  saveUserDayExpenditure,
  userStatistics,
} from '@/lib/client/limited-side-effects'
import { drawWithoutStock } from '@/lib/client/lottery-rand'
import { getUserThreePartyExpenditure, parseThreePartyPrizeList } from '@/lib/client/user-expenditure'
import { StagesError } from '@/lib/client/stages'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const SOURCE_STAGES = 5 // PrizeBagModel::SOURCE_STAGES
const FROM_BARRIER_ID = 5 // OrderModel::FROM_BARRIER_ID
const GOODS_TYPE_BOX = 4
const ACTION_STATUS_NORMAL = 0
const ACTION_STATUS_GOODSBOX = 7
const POINTS_TYPE_ADD = 1
const BUY_STAGES_POINTS_REWARD = 8 // PointsLogModel::BUY_STAGES_POINTS_REWARD
const TICKET_TYPE_ADD = 1
const IS_PLAYING_TIMEOUT = 600
const BOUTIQUE_KEY_STAGES = 'stages'
const HIGH_LEVEL_NAMES = ['超神款', '歐皇款']

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type PrizePoolItem = {
  stages_barrier_prize_id: number
  goods_id: number
  level: number
  probability: number
  is_pass: number
  price: number
  cost_price: number
  recovery_price: number
  goods_type: number
}

async function generateBarrierNumber(stagesBarrierId: number, num: number): Promise<number> {
  const redis = getRedis()
  const cacheKey = buildRedisKey(`stages:barrier:number:${stagesBarrierId}`)
  let number = Number((await redis.get(cacheKey)) ?? NaN)
  if (!Number.isFinite(number)) {
    const [row] = await db
      .select({ sortNum: mhStagesOrder.sortNum })
      .from(mhStagesOrder)
      .where(eq(mhStagesOrder.stagesBarrierId, stagesBarrierId))
      .orderBy(desc(mhStagesOrder.sortNum))
      .limit(1)
    number = Number(row?.sortNum ?? 0)
    await redis.set(cacheKey, String(number))
  }
  await redis.incrby(cacheKey, num)
  return number
}

async function generateStagesTotalNumber(stagesId: number, num: number): Promise<number> {
  const redis = getRedis()
  const cacheKey = buildRedisKey(`stages:number:${stagesId}`)
  let number = Number((await redis.get(cacheKey)) ?? NaN)
  if (!Number.isFinite(number)) {
    const [row] = await db
      .select({ sortNum: mhStagesOrder.stagesTotalSortNum })
      .from(mhStagesOrder)
      .where(eq(mhStagesOrder.stagesId, stagesId))
      .orderBy(desc(mhStagesOrder.stagesTotalSortNum))
      .limit(1)
    number = Number(row?.sortNum ?? 0)
    await redis.set(cacheKey, String(number))
  }
  await redis.incrby(cacheKey, num)
  return number
}

async function getStagesLevelName(level: number): Promise<string> {
  const [row] = await db
    .select({ levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(and(
      eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_STAGES),
      eq(mhBoutique.levelKey, level),
    ))
    .limit(1)
  return row?.levelName ?? ''
}

async function publishHighLevelPrize(args: {
  uid: number
  nickname: string
  goodsImage: string
  levelName: string
  levelKey: number
  goodsName: string
}) {
  if (!HIGH_LEVEL_NAMES.includes(args.levelName)) return
  const redis = getRedis()
  await redis.publish(buildRedisKey('asyncHelper'), JSON.stringify({
    route: 'Asyn\\RecordHighLevelPrizeAsyn',
    params: {
      uid: args.uid,
      nickname: args.nickname,
      goods_image: args.goodsImage,
      level_name: args.levelName,
      level_key: args.levelKey,
      source_type: 'stages',
      goods_name: args.goodsName,
    },
  }))
}

async function drawStagesPrizes(
  pool: PrizePoolItem[],
  num: number,
  user: {
    uid: number
    code: string
    nickname: string
    avatar: string
    vipLevel: number
    userIdentity: number
  },
): Promise<PrizePoolItem[]> {
  if (!(await isThreePartyNotarizationEnabled())) {
    const drawn = drawWithoutStock(pool, num)
    if (drawn.length !== num) throw new StagesError('抽獎失敗，請稍後重試')
    return drawn
  }

  const expenditure = await getUserThreePartyExpenditure(user.uid)
  const res = await fetch('https://lemon-tw.mystixo.com/api/v1/cg', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user: {
        code: user.code,
        nickname: user.nickname,
        avatar: user.avatar,
        vip_level: user.vipLevel,
        user_identity: user.userIdentity,
        total_recharge: expenditure.total_recharge,
        day_profit: expenditure.day_profit,
        total_profit: expenditure.total_profit,
      },
      num,
      prize_data: pool,
    }),
  })
  if (!res.ok) throw new StagesError('三方請求失敗')
  const arr = parseThreePartyPrizeList(await res.json(), num)
  if (!arr) throw new StagesError('三方請求失敗')
  return arr.map((item) => {
    const p = item as Partial<PrizePoolItem>
    return {
      stages_barrier_prize_id: Number(p.stages_barrier_prize_id),
      goods_id: Number(p.goods_id),
      level: Number(p.level),
      probability: Number(p.probability ?? 0),
      is_pass: Number(p.is_pass ?? 0),
      price: Number(p.price ?? 0),
      cost_price: Number(p.cost_price ?? 0),
      recovery_price: Number(p.recovery_price ?? 0),
      goods_type: Number(p.goods_type ?? 0),
    }
  })
}

// 对齐 StagesNotification::notify（含最终关 BoxActivity；WishExhibition / FinishRecord 仍跳过）
export async function notifyStagesPaid(
  tx: Tx,
  orderId: number,
  user: {
    uid: number
    nickname: string
    avatar: string
    points: number
    userIdentity: number
    code?: string
  },
) {
  const [orderData] = await tx.select().from(mhOrder).where(eq(mhOrder.orderId, orderId)).limit(1)
  if (!orderData) throw new StagesError('訂單未找到')

  const [barrier] = await tx
    .select()
    .from(mhStagesBarrier)
    .where(eq(mhStagesBarrier.stagesBarrierId, orderData.sonId))
    .limit(1)
  if (!barrier) throw new StagesError('未找到關卡編號')
  const barrierNum = Number(barrier.barrierNum)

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

  const prizeRows = await tx
    .select({
      stages_barrier_prize_id: mhStagesBarrierPrize.stagesBarrierPrizeId,
      goods_id: mhStagesBarrierPrize.goodsId,
      level: mhStagesBarrierPrize.level,
      probability: mhStagesBarrierPrize.probability,
      is_pass: mhStagesBarrierPrize.isPass,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
      cover_pic: mhGoods.coverPic,
      goods_name: mhGoods.name,
    })
    .from(mhStagesBarrierPrize)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhStagesBarrierPrize.goodsId))
    .where(and(
      eq(mhStagesBarrierPrize.stagesBarrierId, orderData.sonId),
      eq(mhStagesBarrierPrize.status, 0),
    ))
    .orderBy(desc(mhGoods.price), asc(mhStagesBarrierPrize.stagesBarrierPrizeId))

  const pool: PrizePoolItem[] = prizeRows.map(p => ({
    stages_barrier_prize_id: Number(p.stages_barrier_prize_id),
    goods_id: Number(p.goods_id),
    level: Number(p.level),
    probability: Number(p.probability),
    is_pass: Number(p.is_pass ?? 0),
    price: Number(p.price ?? 0),
    cost_price: Number(p.cost_price ?? 0),
    recovery_price: Number(p.recovery_price ?? 0),
    goods_type: Number(p.goods_type ?? 0),
  }))
  if (pool.length === 0) throw new StagesError('未找到賞品')

  let number = await generateBarrierNumber(orderData.sonId, orderData.num)
  let stagesTotalNumber = await generateStagesTotalNumber(orderData.masterId, orderData.num)
  const drawn = await drawStagesPrizes(pool, orderData.num, {
    uid: orderData.uid,
    code: user.code || fullUser?.code || '',
    nickname: user.nickname || fullUser?.nickname || '',
    avatar: user.avatar || fullUser?.avatar || '',
    vipLevel: Number(fullUser?.vipLevel ?? 0),
    userIdentity: Number(user.userIdentity ?? fullUser?.userIdentity ?? 0),
  })

  const now = getHongKongNow()
  let drawPrice = 0
  let passCount = 0
  const groupLevel: Record<number, number> = {}
  const stagesOrderRows: Array<typeof mhStagesOrder.$inferInsert> = []
  const bagRows: Array<typeof mhPrizeBag.$inferInsert> = []
  const bagGoodsIds: number[] = []
  const domain = await getSourceDomainName()
  const goodsMeta = new Map(prizeRows.map(p => [
    Number(p.stages_barrier_prize_id),
    { cover: String(p.cover_pic ?? ''), name: String(p.goods_name ?? '') },
  ]))

  const [maxBarrier] = await tx
    .select({ barrierNum: mhStagesBarrier.barrierNum })
    .from(mhStagesBarrier)
    .where(and(
      eq(mhStagesBarrier.stagesId, orderData.masterId),
      eq(mhStagesBarrier.status, 0),
    ))
    .orderBy(desc(mhStagesBarrier.barrierNum))
    .limit(1)
  const maxBarrierNum = Number(maxBarrier?.barrierNum ?? 0)

  for (const prize of drawn) {
    number += 1
    stagesTotalNumber += 1
    if (prize.is_pass === 1) passCount += 1
    stagesOrderRows.push({
      orderId: orderData.orderId,
      uid: orderData.uid,
      nickname: user.nickname,
      avatar: user.avatar,
      stagesId: orderData.masterId,
      stagesBarrierId: orderData.sonId,
      stagesBarrierPrizeId: prize.stages_barrier_prize_id,
      goodsId: prize.goods_id,
      isPass: prize.is_pass,
      sortNum: number,
      stagesTotalSortNum: stagesTotalNumber,
      createTime: now,
    })
    if (prize.goods_type !== GOODS_TYPE_BOX) drawPrice += prize.price
    bagRows.push({
      uid: orderData.uid,
      orderId: orderData.orderId,
      goodsId: prize.goods_id,
      price: prize.price,
      costPrice: prize.cost_price,
      recoveryPrice: prize.recovery_price,
      sourceId: SOURCE_STAGES,
      actionStatus: prize.goods_type === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
      customData: JSON.stringify({
        stages_id: orderData.masterId,
        stages_barrier_id: orderData.sonId,
        barrier_num: barrierNum,
      }),
      createTime: now,
    })
    bagGoodsIds.push(prize.goods_id)
    groupLevel[prize.level] = (groupLevel[prize.level] ?? 0) + 1

    const levelName = await getStagesLevelName(prize.level)
    const meta = goodsMeta.get(prize.stages_barrier_prize_id)
    await publishHighLevelPrize({
      uid: orderData.uid,
      nickname: user.nickname,
      goodsImage: getFullPath(meta?.cover, domain),
      levelName,
      levelKey: prize.level,
      goodsName: meta?.name ?? '',
    })
  }

  if (stagesOrderRows.length === 0) throw new StagesError('產品庫存不足')

  const insertedOrders = await tx
    .insert(mhStagesOrder)
    .values(stagesOrderRows)
    .returning({ stagesOrderId: mhStagesOrder.stagesOrderId })
  if (insertedOrders.length !== stagesOrderRows.length) throw new StagesError('產品庫存不足')
  await tx.insert(mhPrizeBag).values(bagRows)

  // 抽中通关赏：给下一关加票
  if (passCount > 0) {
    const [nextBarrier] = await tx
      .select()
      .from(mhStagesBarrier)
      .where(and(
        eq(mhStagesBarrier.stagesId, orderData.masterId),
        eq(mhStagesBarrier.status, 0),
        gt(mhStagesBarrier.barrierNum, barrierNum),
      ))
      .orderBy(asc(mhStagesBarrier.barrierNum))
      .limit(1)

    if (nextBarrier) {
      const [ticketRow] = await tx
        .select()
        .from(mhStagesBarrierTickets)
        .where(and(
          eq(mhStagesBarrierTickets.uid, orderData.uid),
          eq(mhStagesBarrierTickets.stagesId, nextBarrier.stagesId),
          eq(mhStagesBarrierTickets.stagesBarrierId, nextBarrier.stagesBarrierId),
        ))
        .limit(1)

      if (ticketRow) {
        const before = Number(ticketRow.ticket)
        const updated = await tx
          .update(mhStagesBarrierTickets)
          .set({
            ticket: sql`${mhStagesBarrierTickets.ticket} + ${passCount}`,
            updateTime: now,
          })
          .where(and(
            eq(mhStagesBarrierTickets.stagesBarrierTicketsId, ticketRow.stagesBarrierTicketsId),
            eq(mhStagesBarrierTickets.ticket, before),
          ))
          .returning({ id: mhStagesBarrierTickets.stagesBarrierTicketsId })
        if (!updated[0]) throw new StagesError('更新用戶關卡票失敗')
        await tx.insert(mhStagesTicketLog).values({
          uid: orderData.uid,
          before,
          num: passCount,
          after: before + passCount,
          type: TICKET_TYPE_ADD,
          stagesId: nextBarrier.stagesId,
          stagesBarrierId: nextBarrier.stagesBarrierId,
          createTime: now,
        })
      }
      else {
        await tx.insert(mhStagesBarrierTickets).values({
          uid: orderData.uid,
          stagesId: nextBarrier.stagesId,
          stagesBarrierId: nextBarrier.stagesBarrierId,
          ticket: passCount,
          createTime: now,
        })
        await tx.insert(mhStagesTicketLog).values({
          uid: orderData.uid,
          before: 0,
          num: passCount,
          after: passCount,
          type: TICKET_TYPE_ADD,
          stagesId: nextBarrier.stagesId,
          stagesBarrierId: nextBarrier.stagesBarrierId,
          createTime: now,
        })
      }
    }
  }

  // 最终关才发盲盒活动奖；通关记录 / 心愿点亮本批仍跳过
  if (maxBarrierNum === barrierNum) {
    const siftData = drawn.map((prize, i) => ({
      uid: orderData.uid,
      order_id: orderData.orderId,
      son_order_id: insertedOrders[i]!.stagesOrderId,
      stages_id: orderData.masterId,
      stages_barrier_id: orderData.sonId,
      barrier_num: barrierNum,
      recovery_price: prize.recovery_price,
    }))
    try {
      await sendStagesBoxActivityReward(tx, orderData.uid, {
        orderId: orderData.orderId,
        masterId: orderData.masterId,
      }, siftData)
    } catch {
      throw new StagesError('活動獎勵發放失敗')
    }
  }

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
          introduce: '購買闖關賞積分獎勵',
          sourceId: BUY_STAGES_POINTS_REWARD,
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
          introduce: '購買闖關賞積分獎勵',
          sourceId: BUY_STAGES_POINTS_REWARD,
          createTime: now,
        })
      }
    }
  }

  const redis = getRedis()
  await redis.set(buildRedisKey(`stages:isplaying:${orderData.masterId}`), '1', 'EX', IS_PLAYING_TIMEOUT)

  const totalCostPrice = bagRows.reduce((s, r) => s + Number(r.costPrice ?? 0), 0)
  await saveUserDayExpenditure(
    tx,
    orderData.uid,
    Number(orderData.realPrice),
    Number(orderData.payMode),
    FROM_BARRIER_ID,
    totalCostPrice,
  )
  await userStatistics(tx, {
    uid: orderData.uid,
    sourceId: orderData.sourceId,
    integral: orderData.integral,
    num: orderData.num,
    price: orderData.price,
  }, groupLevel)
  await addUserExhibitionLightupRecords(tx, [...new Set(bagGoodsIds)], orderData.uid)

  await publishLimitedNotifySideEffects({
    uid: orderData.uid,
    orderId: orderData.orderId,
    userCouponId: Number(orderData.userCouponId),
    userIdentity: Number(user.userIdentity),
    drawPrice,
  })
}
