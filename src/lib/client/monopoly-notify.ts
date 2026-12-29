import 'server-only'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundlessOrder,
  mhBoundlessPrize,
  mhBoutique,
  mhGoods,
  mhOrder,
  mhPrizeBag,
  mhUser,
} from '@/db/schema'
import { isThreePartyNotarizationEnabled } from '@/lib/client/boxes'
import { sendBoundlessBoxActivityReward } from '@/lib/client/box-activity-reward'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'
import {
  addUserExhibitionLightupRecords,
  saveUserDayExpenditure,
  userStatistics,
} from '@/lib/client/limited-side-effects'
import { drawWithoutStock } from '@/lib/client/lottery-rand'
import { getUserThreePartyExpenditure, parseThreePartyPrizeList } from '@/lib/client/user-expenditure'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const SOURCE_GAME = 19 // PrizeBagModel::SOURCE_GAME
const FROM_MONOPOLY_ID = 10 // OrderModel::FROM_MONOPOLY_ID
const GOODS_TYPE_BOX = 4
const ACTION_STATUS_NORMAL = 0
const ACTION_STATUS_GOODSBOX = 7
const LEVEL_LAST_SORT_NUM_CACHE_TTL = 2592000
const IS_PLAYING_TIMEOUT = 600
const BOUTIQUE_KEY_BOUNDLESS = 'boundless'
const HIGH_LEVEL_NAMES = ['超神款', '歐皇款']

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type PrizePoolItem = {
  prize_id: number
  goods_id: number
  level: number
  probability: number
  price: number
  cost_price: number
  recovery_price: number
  goods_type: number
}

export class MonopolyNotifyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MonopolyNotifyError'
  }
}

async function generateNumber(boundlessId: number, num: number): Promise<number> {
  const redis = getRedis()
  const cacheKey = buildRedisKey(`boundless:number:${boundlessId}`)
  let number = Number((await redis.get(cacheKey)) ?? NaN)
  if (!Number.isFinite(number)) {
    const [row] = await db
      .select({ sortNum: mhBoundlessOrder.sortNum })
      .from(mhBoundlessOrder)
      .where(eq(mhBoundlessOrder.boundlessId, boundlessId))
      .orderBy(desc(mhBoundlessOrder.sortNum))
      .limit(1)
    number = Number(row?.sortNum ?? 0)
    await redis.set(cacheKey, String(number))
  }
  await redis.incrby(cacheKey, num)
  return number
}

async function updateLevelSortNum(boundlessId: number, level: number, currentSortNum: number) {
  const redis = getRedis()
  const key = buildRedisKey(`boundless:level:last_sort_num:${level}:${boundlessId}`)
  await redis.set(key, String(currentSortNum), 'EX', LEVEL_LAST_SORT_NUM_CACHE_TTL)
}

async function getBoundlessLevelName(level: number): Promise<string> {
  const [row] = await db
    .select({ levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(and(
      eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_BOUNDLESS),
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
      source_type: 'boundless',
      goods_name: args.goodsName,
    },
  }))
}

async function drawPrizes(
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
    if (drawn.length !== num) throw new MonopolyNotifyError('抽獎失敗，請稍後重試')
    return drawn
  }
  const expenditure = await getUserThreePartyExpenditure(user.uid)
  const res = await fetch('https://lemon-tw.mystixo.com/api/v1/wx', {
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
  if (!res.ok) throw new MonopolyNotifyError('三方請求失敗')
  const arr = parseThreePartyPrizeList(await res.json(), num)
  if (!arr) throw new MonopolyNotifyError('三方請求失敗')
  return arr.map((item) => {
    const p = item as Partial<PrizePoolItem>
    return {
      prize_id: Number(p.prize_id),
      goods_id: Number(p.goods_id),
      level: Number(p.level),
      probability: Number(p.probability ?? 0),
      price: Number(p.price ?? 0),
      cost_price: Number(p.cost_price ?? 0),
      recovery_price: Number(p.recovery_price ?? 0),
      goods_type: Number(p.goods_type ?? 0),
    }
  })
}

// 对齐 MonopolyNotification::notify（赏袋 SOURCE_GAME；含 BoxActivity 无限赏活动）
export async function notifyMonopolyBoundlessPaid(
  tx: Tx,
  orderId: number,
  user: { uid: number, nickname: string, avatar: string, userIdentity: number, code?: string },
) {
  const [orderData] = await tx.select().from(mhOrder).where(eq(mhOrder.orderId, orderId)).limit(1)
  if (!orderData) throw new MonopolyNotifyError('訂單未找到')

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
      prize_id: mhBoundlessPrize.boundlessPrizeId,
      goods_id: mhBoundlessPrize.goodsId,
      level: mhBoundlessPrize.level,
      probability: mhBoundlessPrize.probability,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
      cover_pic: mhGoods.coverPic,
      goods_name: mhGoods.name,
    })
    .from(mhBoundlessPrize)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhBoundlessPrize.goodsId))
    .where(and(
      eq(mhBoundlessPrize.boundlessId, orderData.masterId),
      eq(mhBoundlessPrize.status, 0),
    ))
    .orderBy(desc(mhGoods.price), asc(mhBoundlessPrize.boundlessPrizeId))

  const pool: PrizePoolItem[] = prizeRows.map(p => ({
    prize_id: Number(p.prize_id),
    goods_id: Number(p.goods_id),
    level: Number(p.level),
    probability: Number(p.probability),
    price: Number(p.price ?? 0),
    cost_price: Number(p.cost_price ?? 0),
    recovery_price: Number(p.recovery_price ?? 0),
    goods_type: Number(p.goods_type ?? 0),
  }))
  if (pool.length === 0) throw new MonopolyNotifyError('未找到賞品')

  let number = await generateNumber(orderData.masterId, orderData.num)
  const drawn = await drawPrizes(pool, orderData.num, {
    uid: orderData.uid,
    code: user.code || fullUser?.code || '',
    nickname: user.nickname || fullUser?.nickname || '',
    avatar: user.avatar || fullUser?.avatar || '',
    vipLevel: Number(fullUser?.vipLevel ?? 0),
    userIdentity: Number(user.userIdentity ?? fullUser?.userIdentity ?? 0),
  })

  const now = getHongKongNow()
  const groupLevel: Record<number, number> = {}
  const boundlessOrderRows: Array<typeof mhBoundlessOrder.$inferInsert> = []
  const bagRows: Array<typeof mhPrizeBag.$inferInsert> = []
  const bagGoodsIds: number[] = []
  const domain = await getSourceDomainName()
  const goodsMeta = new Map(prizeRows.map(p => [
    Number(p.prize_id),
    { cover: String(p.cover_pic ?? ''), name: String(p.goods_name ?? '') },
  ]))

  for (let key = 0; key < drawn.length; key++) {
    const prize = drawn[key]!
    number += 1
    boundlessOrderRows.push({
      orderId: orderData.orderId,
      uid: orderData.uid,
      nickname: user.nickname,
      avatar: user.avatar,
      boundlessId: orderData.masterId,
      boundlessPrizeId: prize.prize_id,
      goodsId: prize.goods_id,
      sortNum: number,
      createTime: now,
    })
    bagRows.push({
      uid: orderData.uid,
      orderId: orderData.orderId,
      goodsId: prize.goods_id,
      price: prize.price,
      costPrice: prize.cost_price,
      recoveryPrice: prize.recovery_price,
      sourceId: SOURCE_GAME,
      actionStatus: prize.goods_type === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
      customData: JSON.stringify({ boundless_id: orderData.masterId }),
      createTime: now,
    })
    bagGoodsIds.push(prize.goods_id)
    groupLevel[prize.level] = (groupLevel[prize.level] ?? 0) + 1
    await updateLevelSortNum(orderData.masterId, prize.level, number)

    const levelName = await getBoundlessLevelName(prize.level)
    const meta = goodsMeta.get(prize.prize_id)
    await publishHighLevelPrize({
      uid: orderData.uid,
      nickname: user.nickname,
      goodsImage: getFullPath(meta?.cover, domain),
      levelName,
      levelKey: prize.level,
      goodsName: meta?.name ?? '',
    })
  }

  if (boundlessOrderRows.length === 0) throw new MonopolyNotifyError('產品庫存不足')

  const insertedOrders = await tx
    .insert(mhBoundlessOrder)
    .values(boundlessOrderRows)
    .returning({ boundlessOrderId: mhBoundlessOrder.boundlessOrderId })
  if (insertedOrders.length !== boundlessOrderRows.length) throw new MonopolyNotifyError('產品庫存不足')
  await tx.insert(mhPrizeBag).values(bagRows)

  const siftData = drawn.map((prize, i) => ({
    uid: orderData.uid,
    order_id: orderData.orderId,
    son_order_id: insertedOrders[i]!.boundlessOrderId,
    boundless_id: orderData.masterId,
    goods_id: prize.goods_id,
    level: prize.level,
    recovery_price: prize.recovery_price,
  }))
  try {
    await sendBoundlessBoxActivityReward(tx, orderData.uid, {
      orderId: orderData.orderId,
      masterId: orderData.masterId,
      num: orderData.num,
    }, siftData)
  } catch {
    throw new MonopolyNotifyError('活動獎勵發放失敗')
  }

  const redis = getRedis()
  await redis.set(buildRedisKey(`boundless:isplaying:${orderData.masterId}`), '1', 'EX', IS_PLAYING_TIMEOUT)

  const totalCostPrice = bagRows.reduce((s, r) => s + Number(r.costPrice ?? 0), 0)
  await saveUserDayExpenditure(
    tx,
    orderData.uid,
    Number(orderData.realPrice),
    Number(orderData.payMode),
    FROM_MONOPOLY_ID,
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

  if (Number(user.userIdentity) === 0) {
    await redis.publish(buildRedisKey('asyncHelper'), JSON.stringify({
      route: 'Asyn\\AlarmAysn',
      params: { action: 'loss', masterId: orderData.orderId },
    }))
  }
  void sql
}
