import 'server-only'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhBoundlessPrize,
  mhBoxCoinLog,
  mhCoupon,
  mhGoods,
  mhIntegralLog,
  mhMonopoly,
  mhMonopolyGrid,
  mhMonopolyGridConfig,
  mhMonopolyLog,
  mhMonopolyLottery,
  mhMonopolyStepLog,
  mhMonopolyUser,
  mhMonopolyUserGame,
  mhOrder,
  mhPointsLog,
  mhPrizeBag,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { getConfigMap } from '@/lib/client/config'
import { fenToYuan, getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'
import { setUserProfit } from '@/lib/client/limited-side-effects'
import { MonopolyNotifyError, notifyMonopolyBoundlessPaid } from '@/lib/client/monopoly-notify'
import {
  dbTimestampGte,
  dbTimestampLte,
  getHongKongDateString,
  getHongKongNow,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const TYPE_ZERO = 0
const TYPE_ONE = 1 // 前进
const TYPE_TWO = 2 // 后退
const TYPE_THREE = 3 // 积分
const TYPE_FOUR = 4 // 平台币
const TYPE_FIVE = 5 // 商品
const TYPE_SIX = 6 // 优惠券
const TYPE_SEVEN = 7 // 行动次数
const TYPE_EIGHT = 8 // 无限赏
const TYPE_NINE = 9 // 盲盒币
const COUPON_ATTR_TYPE_FULL_SUB = 1
const EXPIRE_TYPE_DAY = 1
const COUPON_SRC_GAME = 10 // UserCouponsModel::SOURCE_GAME_ACTIVITY
const PRIZE_SRC_GAME = 19 // PrizeBagModel::SOURCE_GAME
const GOODS_TYPE_BOX = 4
const ACTION_GOODSBOX = 7
const ACTION_NORMAL = 0
const TYPE_ADD = 1
const TYPE_SUB = 2
const POINTS_GAME_REWARD = 19
const POINTS_EXCHANGE = 23
const INTEGRAL_GAME_REWARD = 24
const BOX_COIN_GAME_REWARD = 10
const STEP_GAME_ADD = 2
const STEP_GAME_SUB = 3
const STEP_BOUNDLESS_ADD = 4
const STEP_BOUNDLESS_SUB = 5
const STEP_EXCHANGE_ADD = 6
const FROM_MONOPOLY_ID = 10
const PAY_MODE_INTEGRAL = 1
const IS_PAY_YES = 1
const STATUS_NORMAL = 0
const IS_RELEASE_SHOW = 1

const STEP_INTRODUCE: Record<number, string> = {
  1: '任務獎勵',
  2: '大富翁遊戲-獎勵',
  3: '大富翁遊戲-行動消耗',
  4: '大富翁遊戲-無限賞抽獎增加',
  5: '大富翁遊戲-無限賞抽獎抵扣',
  6: '大富翁遊戲-積分抵扣',
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type GridConfigRow = {
  grid_num: number
  type: number
  value: number
  num: number
}

type MonopolyRow = {
  monopoly_id: number
  start_time: Date | null
  end_time: Date | null
  title: string
  introduce: string
  total_grid: number
  is_loop: number
}

export class MonopolyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MonopolyError'
  }
}

function diceRange() {
  const start = Number(process.env.MONOPOLY_START_NUM ?? 1)
  const end = Number(process.env.MONOPOLY_END_NUM ?? 6)
  const a = Number.isFinite(start) && start > 0 ? start : 1
  const b = Number.isFinite(end) && end >= a ? end : 6
  return { start: a, end: b }
}

function randDice() {
  const { start, end } = diceRange()
  return Math.floor(Math.random() * (end - start + 1)) + start
}

async function withUserLock<T>(uid: number, ttlSec: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', ttlSec, 'NX')
  if (!locked) throw new MonopolyError('操作過於頻繁,請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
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
  throw new MonopolyError('建立訂單失敗')
}

async function assertMonopolySwitch() {
  const configMap = await getConfigMap(['is_monopoly_switch', 'monopoly_points'])
  if (Number(configMap.get('is_monopoly_switch') ?? 0) !== 1) {
    throw new MonopolyError('活動未開啟')
  }
  return configMap
}

async function getActiveMonopoly(): Promise<MonopolyRow | null> {
  const now = getHongKongNow()
  const [row] = await db
    .select({
      monopoly_id: mhMonopoly.monopolyId,
      start_time: mhMonopoly.startTime,
      end_time: mhMonopoly.endTime,
      title: mhMonopoly.title,
      introduce: mhMonopoly.introduce,
      total_grid: mhMonopoly.totalGrid,
      is_loop: mhMonopoly.isLoop,
    })
    .from(mhMonopoly)
    .where(and(
      eq(mhMonopoly.status, STATUS_NORMAL),
      eq(mhMonopoly.isRelease, IS_RELEASE_SHOW),
      dbTimestampLte(mhMonopoly.startTime, now),
      dbTimestampGte(mhMonopoly.endTime, now),
    ))
    .orderBy(desc(mhMonopoly.monopolyId))
    .limit(1)
  return row ?? null
}

async function expandGridConfigs(
  configs: GridConfigRow[],
  domain: string,
): Promise<Record<string, unknown>[]> {
  return Promise.all(configs.map(async (v) => {
    if (v.type === TYPE_THREE || v.type === TYPE_FOUR || v.type === TYPE_NINE) {
      return { ...v, value: fenToYuan(v.value) }
    }
    if (v.type === TYPE_FIVE) {
      const [goods] = await db
        .select({
          goods_id: mhGoods.goodsId,
          name: mhGoods.name,
          cover_pic: mhGoods.coverPic,
          price: mhGoods.price,
          cost_price: mhGoods.costPrice,
          recovery_price: mhGoods.recoveryPrice,
          goods_type: mhGoods.goodsType,
        })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, v.value))
        .limit(1)
      if (goods) {
        return {
          ...goods,
          grid_num: v.grid_num,
          type: v.type,
          value: v.value,
          num: v.num,
          price: fenToYuan(goods.price),
          cost_price: fenToYuan(goods.cost_price),
          recovery_price: fenToYuan(goods.recovery_price),
          cover_pic: getFullPath(goods.cover_pic, domain),
        }
      }
    }
    if (v.type === TYPE_SIX) {
      const [coupon] = await db
        .select({
          name: mhCoupon.name,
          attr_type: mhCoupon.attrType,
          attr_value: mhCoupon.attrValue,
          min_price: mhCoupon.minPrice,
          expire_type: mhCoupon.expireType,
          expire_day: mhCoupon.expireDay,
        })
        .from(mhCoupon)
        .where(eq(mhCoupon.couponId, v.value))
        .limit(1)
      if (coupon) {
        return {
          ...coupon,
          grid_num: v.grid_num,
          type: v.type,
          value: Number(coupon.attr_type) === COUPON_ATTR_TYPE_FULL_SUB ? fenToYuan(coupon.attr_value) : v.value,
          min_price: fenToYuan(coupon.min_price),
          num: v.num,
        }
      }
    }
    if (v.type === TYPE_EIGHT) {
      const [boundless] = await db
        .select({
          boundless_id: mhBoundless.boundlessId,
          name: mhBoundless.name,
          price: mhBoundless.price,
          cover_pic: mhBoundless.coverPic,
        })
        .from(mhBoundless)
        .where(eq(mhBoundless.boundlessId, v.value))
        .limit(1)
      if (boundless) {
        return {
          ...boundless,
          grid_num: v.grid_num,
          type: v.type,
          value: v.value,
          num: v.num,
          cover_pic: getFullPath(boundless.cover_pic, domain),
          price: fenToYuan(boundless.price),
        }
      }
    }
    return v
  }))
}

export async function getApiMonopolyDetail(): Promise<{ ok: true, data: Record<string, unknown> } | { ok: false, msg: string }> {
  try {
    const [configMap, domain] = await Promise.all([
      assertMonopolySwitch(),
      getSourceDomainName(),
    ])
    const monopoly = await getActiveMonopoly()
    if (!monopoly) return { ok: false, msg: '活動不存在或未開始' }

    const monopolyData = {
      ...monopoly,
      exchange_points: configMap.get('monopoly_points') ?? 0,
    }

    const grids = await db
      .select({ grid_num: mhMonopolyGrid.gridNum, cover_pic: mhMonopolyGrid.coverPic })
      .from(mhMonopolyGrid)
      .where(eq(mhMonopolyGrid.monopolyId, monopoly.monopoly_id))

    const gridList = await Promise.all(grids.map(async (grid) => {
      const configs = await db
        .select({
          grid_num: mhMonopolyGridConfig.gridNum,
          type: mhMonopolyGridConfig.type,
          value: mhMonopolyGridConfig.value,
          num: mhMonopolyGridConfig.num,
        })
        .from(mhMonopolyGridConfig)
        .where(and(
          eq(mhMonopolyGridConfig.monopolyId, monopoly.monopoly_id),
          eq(mhMonopolyGridConfig.gridNum, grid.grid_num),
          eq(mhMonopolyGridConfig.status, STATUS_NORMAL),
        ))
      const list = await expandGridConfigs(configs, domain)
      return {
        grid_num: grid.grid_num,
        cover_pic: getFullPath(grid.cover_pic, domain),
        type: configs[0]?.type ?? null,
        list,
      }
    }))

    return { ok: true, data: { monopoly: monopolyData, grid_list: gridList } }
  }
  catch (e) {
    if (e instanceof MonopolyError) return { ok: false, msg: e.message }
    throw e
  }
}

export async function getApiMonopolyGridDetail(monopolyId: number, gridNum: number) {
  const domain = await getSourceDomainName()
  const configs = await db
    .select({
      grid_num: mhMonopolyGridConfig.gridNum,
      type: mhMonopolyGridConfig.type,
      value: mhMonopolyGridConfig.value,
      num: mhMonopolyGridConfig.num,
    })
    .from(mhMonopolyGridConfig)
    .where(and(
      eq(mhMonopolyGridConfig.monopolyId, monopolyId),
      eq(mhMonopolyGridConfig.gridNum, gridNum),
      eq(mhMonopolyGridConfig.status, STATUS_NORMAL),
    ))
  const list = await expandGridConfigs(configs, domain)
  return { list }
}

export async function initMonopolyGame(uid: number) {
  await assertMonopolySwitch()
  const monopoly = await getActiveMonopoly()
  if (!monopoly) throw new MonopolyError('活動不存在或未開始')

  const [[mu], [user], [userGame]] = await Promise.all([
    db.select({ monopolyNum: mhMonopolyUser.monopolyNum })
      .from(mhMonopolyUser)
      .where(and(eq(mhMonopolyUser.uid, uid), eq(mhMonopolyUser.monopolyId, monopoly.monopoly_id)))
      .limit(1),
    db.select({ points: mhUser.points, integral: mhUser.integral })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1),
    db.select()
      .from(mhMonopolyUserGame)
      .where(and(eq(mhMonopolyUserGame.uid, uid), eq(mhMonopolyUserGame.monopolyId, monopoly.monopoly_id)))
      .orderBy(desc(mhMonopolyUserGame.gameId), desc(mhMonopolyUserGame.createTime))
      .limit(1),
  ])

  const data: Record<string, unknown> = {
    this_grid: 0,
    is_game: 0,
    type: 0,
    grid_num: 0,
    monopolyNum: Number(mu?.monopolyNum ?? 0),
    pointsNum: fenToYuan(user?.points ?? 0),
    integralNum: fenToYuan(user?.integral ?? 0),
  }

  if (userGame) {
    data.this_grid = Number(userGame.thisGrid ?? 0)
    if (Number(userGame.status) === 0) {
      const dice = Number(userGame.diceNum ?? 0)
      data.grid_num = Math.abs(dice)
      data.this_grid = Number(userGame.thisGrid ?? 0) - dice
      data.type = dice > 0 ? 1 : 2
    }
  }
  return data
}

function buildInsertLog(args: {
  uid: number
  monopolyId: number
  gameId: number
  thisGrid: number
  diceNum: number
  points: number
  pointsNum: number
  integralNum: number
  value: GridConfigRow
  price?: number
  costPrice?: number
  recoveryPrice?: number
  couponId?: number
  boxCoinNum?: number
  lotteryNum?: number
  now: Date
  dateStr: string
}): typeof mhMonopolyLog.$inferInsert {
  return {
    uid: args.uid,
    monopolyId: args.monopolyId,
    gameId: args.gameId,
    gridNum: args.thisGrid,
    diceNum: args.diceNum,
    type: args.value.type,
    value: args.value.value,
    num: args.value.num,
    points: args.points,
    pointsNum: args.pointsNum,
    integralNum: args.integralNum,
    price: args.price ?? 0,
    costPrice: args.costPrice ?? 0,
    recoveryPrice: args.recoveryPrice ?? 0,
    couponId: args.couponId ?? 0,
    boxCoinNum: args.boxCoinNum ?? 0,
    lotteryNum: args.lotteryNum ?? 0,
    createTime: args.now,
    updateTime: args.now,
    date: args.dateStr,
  }
}

async function insertStepLog(
  tx: Tx,
  uid: number,
  before: number,
  num: number,
  type: number,
  sourceId: number,
  monopolyId: number,
  boundlessId = 0,
  introduce = '',
) {
  const after = type === TYPE_SUB ? before - num : type === TYPE_ADD ? before + num : 0
  await tx.insert(mhMonopolyStepLog).values({
    uid,
    taskId: 0,
    type,
    before,
    after,
    num,
    sourceId,
    introduce: introduce || STEP_INTRODUCE[sourceId] || '',
    boundlessId,
    monopolyId,
    createTime: getHongKongNow(),
  })
}

async function gameAddOrSub(
  tx: Tx,
  uid: number,
  thisGrid: number,
  totalGrid: number,
  monopoly: MonopolyRow,
  value: GridConfigRow,
  forward: boolean,
) {
  const delta = value.value
  let gridNum2 = forward ? thisGrid + delta : thisGrid - delta
  let gridNum = gridNum2
  let gameOver = 0
  if (gridNum >= monopoly.total_grid) {
    gameOver = 1
    gridNum = monopoly.total_grid
    if (monopoly.is_loop > 0) {
      gridNum = gridNum2 - monopoly.total_grid
      gameOver = 0
      if (gridNum === 0) gridNum = monopoly.total_grid
    }
  }
  let finalNum = 0
  if (monopoly.is_loop === 0 && gameOver === 1) {
    finalNum = monopoly.total_grid - thisGrid
  }
  const now = getHongKongNow()
  await tx.insert(mhMonopolyUserGame).values({
    uid,
    monopolyId: monopoly.monopoly_id,
    thisGrid: gridNum,
    totalGrid: forward ? totalGrid + delta : totalGrid - delta,
    diceNum: forward ? delta : -delta,
    points: 0,
    gameOver,
    status: 0,
    createTime: now,
    updateTime: now,
  })
  return { gridNum, finalNum }
}

async function getGameReward(
  tx: Tx,
  uid: number,
  monopoly: MonopolyRow,
  gameId: number,
  thisGridNum: number,
  diceNum: number,
  totalGrid: number,
  finalNumIn = 0,
) {
  const monopolyId = monopoly.monopoly_id
  const points = 1
  const domain = await getSourceDomainName()
  const now = getHongKongNow()
  const dateStr = getHongKongDateString()

  const rewardList = await tx
    .select({
      grid_num: mhMonopolyGridConfig.gridNum,
      type: mhMonopolyGridConfig.type,
      value: mhMonopolyGridConfig.value,
      num: mhMonopolyGridConfig.num,
    })
    .from(mhMonopolyGridConfig)
    .where(and(
      eq(mhMonopolyGridConfig.monopolyId, monopolyId),
      eq(mhMonopolyGridConfig.gridNum, thisGridNum),
      eq(mhMonopolyGridConfig.status, STATUS_NORMAL),
    ))
  if (rewardList.length === 0) throw new MonopolyError('遊戲異常,請稍後重試')

  const [user] = await tx
    .select({
      integral: mhUser.integral,
      points: mhUser.points,
      userIdentity: mhUser.userIdentity,
      boxCoin: mhUser.boxCoin,
    })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user) throw new MonopolyError('用戶不存在')

  const [monopolyUser] = await tx
    .select()
    .from(mhMonopolyUser)
    .where(and(eq(mhMonopolyUser.uid, uid), eq(mhMonopolyUser.monopolyId, monopolyId)))
    .limit(1)
  let monopolyNum = Number(monopolyUser?.monopolyNum ?? 0)
  let integralNum = Number(user.integral)
  let boxCoinNum = Number(user.boxCoin)
  let pointsNum = Number(user.points)
  let finalNum = finalNumIn

  const updated = await tx
    .update(mhMonopolyUserGame)
    .set({ status: 1, updateTime: now })
    .where(and(
      eq(mhMonopolyUserGame.uid, uid),
      eq(mhMonopolyUserGame.monopolyId, monopolyId),
      eq(mhMonopolyUserGame.gameId, gameId),
      eq(mhMonopolyUserGame.status, 0),
    ))
    .returning({ gameId: mhMonopolyUserGame.gameId })
  if (updated.length === 0) throw new MonopolyError('遊戲異常,請稍後重試')

  const data: {
    game: Record<string, unknown>
    prize_list: Record<string, unknown>[]
  } = {
    game: { this_grid: thisGridNum, dice_num: diceNum, monopolyNum, grid_num: 0, type: 0 },
    prize_list: [],
  }

  const insertBatch: Array<typeof mhMonopolyLog.$inferInsert> = []

  for (const value of rewardList) {
    switch (value.type) {
      case TYPE_ZERO: {
        insertBatch.push(buildInsertLog({
          uid, monopolyId, gameId, thisGrid: thisGridNum, diceNum, points,
          pointsNum, integralNum, value, now, dateStr,
        }))
        data.game = { this_grid: thisGridNum, dice_num: diceNum, monopolyNum, grid_num: 0, type: 0 }
        break
      }
      case TYPE_ONE: {
        insertBatch.push(buildInsertLog({
          uid, monopolyId, gameId, thisGrid: thisGridNum, diceNum, points,
          pointsNum: 0, integralNum: 0, value, now, dateStr,
        }))
        const gameAdd = await gameAddOrSub(tx, uid, thisGridNum, totalGrid, monopoly, value, true)
        finalNum = gameAdd.finalNum
        data.game = {
          this_grid: gameAdd.gridNum, dice_num: diceNum, monopolyNum,
          grid_num: value.value, type: 1,
        }
        break
      }
      case TYPE_TWO: {
        const gameSub = await gameAddOrSub(tx, uid, thisGridNum, totalGrid, monopoly, value, false)
        finalNum = gameSub.finalNum
        insertBatch.push(buildInsertLog({
          uid, monopolyId, gameId, thisGrid: thisGridNum, diceNum: -diceNum, points,
          pointsNum: 0, integralNum: 0, value, now, dateStr,
        }))
        data.game = {
          this_grid: gameSub.gridNum, dice_num: diceNum, monopolyNum,
          grid_num: value.value, type: 2,
        }
        break
      }
      case TYPE_THREE: {
        const payPoints = value.value
        const before = pointsNum
        const res = await tx
          .update(mhUser)
          .set({ points: sql`${mhUser.points} + ${payPoints}` })
          .where(and(eq(mhUser.uid, uid), eq(mhUser.points, before)))
          .returning({ uid: mhUser.uid })
        if (res.length === 0) throw new MonopolyError('遊戲異常,請稍後重試')
        await tx.insert(mhPointsLog).values({
          uid, type: TYPE_ADD, before, num: payPoints, after: before + payPoints,
          introduce: '大富翁獎勵', sourceId: POINTS_GAME_REWARD, createTime: now,
        })
        pointsNum = before + payPoints
        insertBatch.push(buildInsertLog({
          uid, monopolyId, gameId, thisGrid: thisGridNum, diceNum, points,
          pointsNum: payPoints, integralNum: 0, value, now, dateStr,
        }))
        data.prize_list.push({ game_type: 3, points: fenToYuan(payPoints) })
        break
      }
      case TYPE_FOUR: {
        const payIntegral = value.value
        const before = integralNum
        const res = await tx
          .update(mhUser)
          .set({ integral: sql`${mhUser.integral} + ${payIntegral}` })
          .where(and(eq(mhUser.uid, uid), eq(mhUser.integral, before)))
          .returning({ uid: mhUser.uid })
        if (res.length === 0) throw new MonopolyError('遊戲異常,請稍後重試')
        await tx.insert(mhIntegralLog).values({
          uid, type: TYPE_ADD, before, num: payIntegral, after: before + payIntegral,
          introduce: '大富翁獎勵', sourceId: INTEGRAL_GAME_REWARD, createTime: now,
        })
        integralNum = before + payIntegral
        insertBatch.push(buildInsertLog({
          uid, monopolyId, gameId, thisGrid: thisGridNum, diceNum, points,
          pointsNum: 0, integralNum: payIntegral, value, now, dateStr,
        }))
        data.prize_list.push({ game_type: 4, integral: fenToYuan(payIntegral) })
        await setUserProfit(tx, uid, payIntegral)
        break
      }
      case TYPE_FIVE: {
        const [goods] = await tx
          .select({
            goodsId: mhGoods.goodsId,
            price: mhGoods.price,
            costPrice: mhGoods.costPrice,
            name: mhGoods.name,
            coverPic: mhGoods.coverPic,
            recoveryPrice: mhGoods.recoveryPrice,
            goodsType: mhGoods.goodsType,
          })
          .from(mhGoods)
          .where(eq(mhGoods.goodsId, value.value))
          .limit(1)
        if (!goods) throw new MonopolyError('遊戲異常,請稍後重試')
        const [logRow] = await tx.insert(mhMonopolyLog).values(buildInsertLog({
          uid, monopolyId, gameId, thisGrid: thisGridNum, diceNum, points,
          pointsNum: 0, integralNum: 0, value,
          price: Number(goods.price), costPrice: Number(goods.costPrice),
          recoveryPrice: Number(goods.recoveryPrice), now, dateStr,
        })).returning({ id: mhMonopolyLog.monopolyLogId })
        if (!logRow) throw new MonopolyError('遊戲異常,請稍後重試')
        for (let i = 0; i < value.num; i++) {
          await tx.insert(mhPrizeBag).values({
            uid,
            goodsId: value.value,
            orderId: 0,
            price: Number(goods.price),
            costPrice: Number(goods.costPrice),
            recoveryPrice: Number(goods.recoveryPrice),
            sourceId: PRIZE_SRC_GAME,
            actionStatus: goods.goodsType === GOODS_TYPE_BOX ? ACTION_GOODSBOX : ACTION_NORMAL,
            createTime: now,
            customData: JSON.stringify({ game_id: gameId, monopoly_log_id: logRow.id }),
          })
        }
        await setUserProfit(tx, uid, Number(goods.costPrice) * value.num)
        data.prize_list.push({
          game_type: 5,
          goods_id: goods.goodsId,
          name: goods.name,
          cover_pic: getFullPath(goods.coverPic, domain),
          num: value.num,
          price: fenToYuan(goods.price),
          cost_price: fenToYuan(goods.costPrice),
          recovery_price: fenToYuan(goods.recoveryPrice),
        })
        break
      }
      case TYPE_SIX: {
        const [coupon] = await tx
          .select({
            couponId: mhCoupon.couponId,
            name: mhCoupon.name,
            attrType: mhCoupon.attrType,
            attrValue: mhCoupon.attrValue,
            minPrice: mhCoupon.minPrice,
            expireType: mhCoupon.expireType,
            expireDay: mhCoupon.expireDay,
          })
          .from(mhCoupon)
          .where(eq(mhCoupon.couponId, value.value))
          .limit(1)
        if (!coupon) throw new MonopolyError('遊戲異常,請稍後重試')
        let expireTime = 0
        if (coupon.expireType === EXPIRE_TYPE_DAY) {
          const yesterdayEnd = Math.floor(new Date(`${getHongKongDateString()}T23:59:59+08:00`).getTime() / 1000) - 86400
          expireTime = yesterdayEnd + Number(coupon.expireDay) * 86400
        }
        for (let i = 0; i < value.num; i++) {
          const [uc] = await tx.insert(mhUserCoupons).values({
            uid,
            couponId: coupon.couponId,
            expireTime,
            sourceId: COUPON_SRC_GAME,
            createTime: now,
          }).returning({ id: mhUserCoupons.userCouponId })
          if (!uc) throw new MonopolyError('遊戲異常,請稍後重試')
          await tx.insert(mhUserCouponsSourceRecord).values({
            userCouponId: uc.id,
            sendUid: 0,
            receiveUid: uid,
            couponId: coupon.couponId,
            sourceId: COUPON_SRC_GAME,
            introduce: `大富翁遊戲活動獎勵, 活動ID:${monopolyId},玩家遊戲時id:${gameId}`,
            createTime: now,
          })
        }
        insertBatch.push(buildInsertLog({
          uid, monopolyId, gameId, thisGrid: thisGridNum, diceNum, points,
          pointsNum: 0, integralNum: 0, value, couponId: coupon.couponId, now, dateStr,
        }))
        data.prize_list.push({
          game_type: 6,
          name: coupon.name,
          attr_type: coupon.attrType,
          value: coupon.attrType === COUPON_ATTR_TYPE_FULL_SUB ? fenToYuan(coupon.attrValue) : value.value,
          min_price: fenToYuan(coupon.minPrice),
          num: value.num,
          expire_type: coupon.expireType,
          expire_day: coupon.expireDay,
        })
        break
      }
      case TYPE_SEVEN: {
        if (monopolyUser) {
          const res = await tx
            .update(mhMonopolyUser)
            .set({ monopolyNum: sql`${mhMonopolyUser.monopolyNum} + ${value.value}`, updateTime: now })
            .where(and(
              eq(mhMonopolyUser.uid, uid),
              eq(mhMonopolyUser.monopolyId, monopolyId),
              eq(mhMonopolyUser.monopolyNum, monopolyNum),
            ))
            .returning({ id: mhMonopolyUser.monopolyUserId })
          if (res.length === 0) throw new MonopolyError('遊戲異常,請稍後重試')
        }
        else {
          await tx.insert(mhMonopolyUser).values({
            uid, monopolyId, monopolyNum: value.value, createTime: now, updateTime: now,
          })
        }
        await insertStepLog(tx, uid, monopolyNum, value.value, TYPE_ADD, STEP_GAME_ADD, monopolyId)
        monopolyNum += value.value
        data.game.monopolyNum = monopolyNum
        insertBatch.push(buildInsertLog({
          uid, monopolyId, gameId, thisGrid: thisGridNum, diceNum, points,
          pointsNum: 0, integralNum: 0, value, now, dateStr,
        }))
        data.prize_list.push({ game_type: 7, action_num: value.value })
        break
      }
      case TYPE_EIGHT: {
        const [lottery] = await tx
          .select()
          .from(mhMonopolyLottery)
          .where(and(
            eq(mhMonopolyLottery.uid, uid),
            eq(mhMonopolyLottery.monopolyId, monopolyId),
            eq(mhMonopolyLottery.activityId, value.value),
          ))
          .limit(1)
        let boundlessNum = 0
        if (lottery) {
          boundlessNum = Number(lottery.lotteryNum ?? 0)
          const res = await tx
            .update(mhMonopolyLottery)
            .set({ lotteryNum: sql`${mhMonopolyLottery.lotteryNum} + ${value.num}`, updateTime: now })
            .where(and(
              eq(mhMonopolyLottery.lotteryId, lottery.lotteryId),
              eq(mhMonopolyLottery.lotteryNum, boundlessNum),
            ))
            .returning({ id: mhMonopolyLottery.lotteryId })
          if (res.length === 0) throw new MonopolyError('遊戲異常,請稍後重試')
        }
        else {
          await tx.insert(mhMonopolyLottery).values({
            uid,
            monopolyId,
            activityId: value.value,
            lotteryNum: value.num,
            type: value.type,
            createTime: now,
            updateTime: now,
          })
        }
        const [logRow] = await tx.insert(mhMonopolyLog).values(buildInsertLog({
          uid, monopolyId, gameId, thisGrid: thisGridNum, diceNum, points,
          pointsNum: 0, integralNum: 0, value, lotteryNum: value.num, now, dateStr,
        })).returning({ id: mhMonopolyLog.monopolyLogId })
        if (!logRow) throw new MonopolyError('遊戲異常,請稍後重試')
        const [boundless] = await tx
          .select({
            boundlessId: mhBoundless.boundlessId,
            name: mhBoundless.name,
            price: mhBoundless.price,
            coverPic: mhBoundless.coverPic,
          })
          .from(mhBoundless)
          .where(eq(mhBoundless.boundlessId, value.value))
          .limit(1)
        if (!boundless) throw new MonopolyError('遊戲異常,請稍後重試')
        await insertStepLog(tx, uid, boundlessNum, value.num, TYPE_ADD, STEP_BOUNDLESS_ADD, monopolyId, value.value)
        data.prize_list.push({
          game_type: 8,
          boundless_id: boundless.boundlessId,
          name: boundless.name,
          price: fenToYuan(boundless.price),
          cover_pic: getFullPath(boundless.coverPic, domain),
          num: value.num,
          activity_num: value.num,
          monopoly_log_id: logRow.id,
        })
        break
      }
      case TYPE_NINE: {
        const payBoxCoin = value.value
        const before = boxCoinNum
        const res = await tx
          .update(mhUser)
          .set({ boxCoin: sql`${mhUser.boxCoin} + ${payBoxCoin}` })
          .where(and(eq(mhUser.uid, uid), eq(mhUser.boxCoin, before)))
          .returning({ uid: mhUser.uid })
        if (res.length === 0) throw new MonopolyError('遊戲異常,請稍後重試')
        await tx.insert(mhBoxCoinLog).values({
          uid, type: TYPE_ADD, before, num: payBoxCoin, after: before + payBoxCoin,
          introduce: '大富翁獎勵', sourceId: BOX_COIN_GAME_REWARD, createTime: now,
        })
        boxCoinNum = before + payBoxCoin
        insertBatch.push(buildInsertLog({
          uid, monopolyId, gameId, thisGrid: thisGridNum, diceNum, points,
          pointsNum: 0, integralNum: 0, value, boxCoinNum, now, dateStr,
        }))
        data.prize_list.push({ game_type: 9, box_coin_num: fenToYuan(payBoxCoin) })
        await setUserProfit(tx, uid, payBoxCoin)
        break
      }
      default:
        break
    }
  }

  if (insertBatch.length > 0) {
    await tx.insert(mhMonopolyLog).values(insertBatch)
  }

  data.game.integralNum = fenToYuan(integralNum)
  data.game.pointsNum = fenToYuan(pointsNum)
  data.game.boxCoinNum = fenToYuan(boxCoinNum)
  data.game.final_num = finalNum
  data.game.monopolyNum = monopolyNum
  return data
}

export async function startMonopolyGame(uid: number, currentGrid: number) {
  await assertMonopolySwitch()
  return withUserLock(uid, 5, async () => {
    const monopoly = await getActiveMonopoly()
    if (!monopoly) throw new MonopolyError('活動不存在或未開始')
    const monopolyId = monopoly.monopoly_id

    return db.transaction(async (tx) => {
      const [userMonopolyGame] = await tx
        .select()
        .from(mhMonopolyUserGame)
        .where(and(eq(mhMonopolyUserGame.uid, uid), eq(mhMonopolyUserGame.monopolyId, monopolyId)))
        .orderBy(desc(mhMonopolyUserGame.gameId), desc(mhMonopolyUserGame.createTime))
        .limit(1)

      if (userMonopolyGame && currentGrid !== Number(userMonopolyGame.thisGrid ?? 0)) {
        throw new MonopolyError('遊戲狀態異常,請重新進入')
      }
      if (monopoly.is_loop === 0 && userMonopolyGame && Number(userMonopolyGame.gameOver) === 1) {
        throw new MonopolyError('遊戲已結束')
      }

      // 未结算：只领奖励（前进/后退链）
      if (userMonopolyGame && Number(userMonopolyGame.status) === 0) {
        const gameId = userMonopolyGame.gameId
        const gridNum = Number(userMonopolyGame.thisGrid ?? 0)
        const totalGrid = Number(userMonopolyGame.totalGrid ?? 0)
        const diceNum = Math.abs(Number(userMonopolyGame.diceNum ?? 0))
        return getGameReward(tx, uid, monopoly, gameId, gridNum, diceNum, totalGrid)
      }

      const now = getHongKongNow()
      const pointsCost = 1
      const totalGrid = Number(userMonopolyGame?.totalGrid ?? 0)
      const thisGrid = Number(userMonopolyGame?.thisGrid ?? 0)
      const diceNum = randDice()
      let gridNum2 = thisGrid + diceNum
      let gridNum = gridNum2
      let gameOver = 0
      if (gridNum >= monopoly.total_grid) {
        gameOver = 1
        gridNum = monopoly.total_grid
        if (monopoly.is_loop > 0) {
          gridNum = gridNum2 - monopoly.total_grid
          if (gridNum === 0) gridNum = monopoly.total_grid
          gameOver = 0
        }
      }
      let finalNum = 0
      if (monopoly.is_loop === 0 && gameOver === 1) {
        finalNum = monopoly.total_grid - thisGrid
      }

      const [mu] = await tx
        .select({ monopolyUserId: mhMonopolyUser.monopolyUserId, monopolyNum: mhMonopolyUser.monopolyNum })
        .from(mhMonopolyUser)
        .where(and(eq(mhMonopolyUser.uid, uid), eq(mhMonopolyUser.monopolyId, monopolyId)))
        .limit(1)
      const monopolyNum = Number(mu?.monopolyNum ?? 0)
      if (monopolyNum < pointsCost) throw new MonopolyError('行動次數不足')

      const dec = await tx
        .update(mhMonopolyUser)
        .set({ monopolyNum: sql`${mhMonopolyUser.monopolyNum} - ${pointsCost}`, updateTime: now })
        .where(and(
          eq(mhMonopolyUser.uid, uid),
          eq(mhMonopolyUser.monopolyId, monopolyId),
          eq(mhMonopolyUser.monopolyNum, monopolyNum),
        ))
        .returning({ id: mhMonopolyUser.monopolyUserId })
      if (dec.length === 0) throw new MonopolyError('行動次數不足')

      const [game] = await tx.insert(mhMonopolyUserGame).values({
        uid,
        monopolyId,
        thisGrid: gridNum,
        totalGrid: totalGrid + diceNum,
        diceNum,
        points: pointsCost,
        gameOver,
        status: 0,
        createTime: now,
        updateTime: now,
      }).returning({ gameId: mhMonopolyUserGame.gameId })
      if (!game) throw new MonopolyError('遊戲異常,請稍後重試')

      await insertStepLog(tx, uid, monopolyNum, pointsCost, TYPE_SUB, STEP_GAME_SUB, monopolyId)
      return getGameReward(tx, uid, monopoly, game.gameId, gridNum, diceNum, totalGrid + diceNum, finalNum)
    })
  })
}

export async function userGameRecord(uid: number, monopolyId: number, page: number, pageSize: number) {
  await assertMonopolySwitch()
  const monopoly = await getActiveMonopoly()
  if (!monopoly) throw new MonopolyError('活動不存在或未開始')

  const typeInfo = [3, 4, 5, 6, 7, 8, 9]
  const offset = (page - 1) * pageSize
  const rows = await db
    .select({
      game_id: mhMonopolyUserGame.gameId,
      create_time: mhMonopolyUserGame.createTime,
      type: mhMonopolyLog.type,
      value: mhMonopolyLog.value,
      num: mhMonopolyLog.num,
      lottery_num: mhMonopolyLog.lotteryNum,
      monopoly_log_id: mhMonopolyLog.monopolyLogId,
    })
    .from(mhMonopolyUserGame)
    .leftJoin(mhMonopolyLog, eq(mhMonopolyLog.gameId, mhMonopolyUserGame.gameId))
    .where(and(
      eq(mhMonopolyUserGame.uid, uid),
      eq(mhMonopolyUserGame.monopolyId, monopolyId),
      inArray(mhMonopolyLog.type, typeInfo),
    ))
    .orderBy(desc(mhMonopolyUserGame.gameId), desc(mhMonopolyUserGame.createTime))
    .limit(pageSize)
    .offset(offset)

  const domain = await getSourceDomainName()
  const list: Record<string, unknown>[] = []
  for (const raw of rows) {
    let v: Record<string, unknown> = {
      game_id: raw.game_id,
      create_time: raw.create_time,
      type: raw.type,
      value: raw.value,
      num: raw.num,
      lottery_num: raw.lottery_num,
      monopoly_log_id: raw.monopoly_log_id,
    }
    const t = Number(raw.type)
    if (t === TYPE_THREE || t === TYPE_FOUR || t === TYPE_NINE) {
      v.value = fenToYuan(Number(raw.value))
    }
    else if (t === TYPE_FIVE) {
      const [goods] = await db
        .select({
          goods_id: mhGoods.goodsId,
          name: mhGoods.name,
          price: mhGoods.price,
          cover_pic: mhGoods.coverPic,
        })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, Number(raw.value)))
        .limit(1)
      if (goods) {
        v = {
          ...goods,
          type: t,
          value: raw.value,
          num: raw.num,
          price: fenToYuan(goods.price),
          cover_pic: getFullPath(goods.cover_pic, domain),
          create_time: raw.create_time,
          monopoly_log_id: raw.monopoly_log_id,
        }
      }
    }
    else if (t === TYPE_SIX) {
      const [coupon] = await db
        .select({ name: mhCoupon.name })
        .from(mhCoupon)
        .where(eq(mhCoupon.couponId, Number(raw.value)))
        .limit(1)
      if (coupon) {
        v = {
          ...coupon,
          type: t,
          value: raw.value,
          num: raw.num,
          create_time: raw.create_time,
          monopoly_log_id: raw.monopoly_log_id,
        }
      }
    }
    else if (t === TYPE_EIGHT) {
      const [boundless] = await db
        .select({
          boundless_id: mhBoundless.boundlessId,
          name: mhBoundless.name,
          price: mhBoundless.price,
          cover_pic: mhBoundless.coverPic,
        })
        .from(mhBoundless)
        .where(eq(mhBoundless.boundlessId, Number(raw.value)))
        .limit(1)
      if (boundless) {
        v = {
          ...boundless,
          activity_num: Number(raw.lottery_num ?? 0),
          type: t,
          value: raw.value,
          num: raw.num,
          cover_pic: getFullPath(boundless.cover_pic, domain),
          price: fenToYuan(boundless.price),
          create_time: raw.create_time,
          monopoly_log_id: raw.monopoly_log_id,
        }
      }
    }
    list.push(v)
  }
  return list
}

export async function exchangeMonopolyPoints(uid: number, num: number) {
  await assertMonopolySwitch()
  return withUserLock(uid, 20, async () => {
    const monopoly = await getActiveMonopoly()
    if (!monopoly) throw new MonopolyError('活動不存在或未開始')

    const monopolyPointsYuan = await getConfigValue('monopoly_points', '0')
    if (!monopolyPointsYuan || Number(monopolyPointsYuan) <= 0) {
      throw new MonopolyError('兌換失敗')
    }
    const monopolyPoints = yuanToFen(monopolyPointsYuan)
    const pointsName = (await getConfigValue('platform_points', '')) || '積分'
    const payPoints = num * monopolyPoints
    const monopolyId = monopoly.monopoly_id
    const now = getHongKongNow()

    await db.transaction(async (tx) => {
      const [user] = await tx
        .select({ points: mhUser.points })
        .from(mhUser)
        .where(eq(mhUser.uid, uid))
        .limit(1)
      if (!user || Number(user.points) < payPoints) {
        throw new MonopolyError(`${pointsName}餘額不足`)
      }
      const before = Number(user.points)
      const dec = await tx
        .update(mhUser)
        .set({ points: sql`${mhUser.points} - ${payPoints}` })
        .where(and(eq(mhUser.uid, uid), eq(mhUser.points, before), sql`${mhUser.points} >= ${payPoints}`))
        .returning({ uid: mhUser.uid })
      if (dec.length === 0) throw new MonopolyError('兌換失敗')

      await tx.insert(mhPointsLog).values({
        uid,
        type: TYPE_SUB,
        before,
        num: payPoints,
        after: before - payPoints,
        introduce: `消耗${payPoints}${pointsName}兌換大富翁遊戲次數：${num}`,
        sourceId: POINTS_EXCHANGE,
        createTime: now,
      })

      const [mu] = await tx
        .select()
        .from(mhMonopolyUser)
        .where(and(eq(mhMonopolyUser.uid, uid), eq(mhMonopolyUser.monopolyId, monopolyId)))
        .limit(1)
      const monopolyNum = Number(mu?.monopolyNum ?? 0)
      if (mu) {
        const inc = await tx
          .update(mhMonopolyUser)
          .set({ monopolyNum: sql`${mhMonopolyUser.monopolyNum} + ${num}`, updateTime: now })
          .where(and(
            eq(mhMonopolyUser.uid, uid),
            eq(mhMonopolyUser.monopolyId, monopolyId),
            eq(mhMonopolyUser.monopolyNum, monopolyNum),
          ))
          .returning({ id: mhMonopolyUser.monopolyUserId })
        if (inc.length === 0) throw new MonopolyError('兌換失敗')
      }
      else {
        await tx.insert(mhMonopolyUser).values({
          uid, monopolyId, monopolyNum: num, createTime: now, updateTime: now,
        })
      }
      await insertStepLog(tx, uid, monopolyNum, num, TYPE_ADD, STEP_EXCHANGE_ADD, monopolyId)
    })
    return null
  })
}

export async function previewMonopolyBoundless(uid: number, boundlessId: number, monopolyLogId: number, num: number) {
  await assertMonopolySwitch()
  const monopoly = await getActiveMonopoly()
  if (!monopoly) throw new MonopolyError('活動不存在或未開始')

  const [box] = await db
    .select()
    .from(mhBoundless)
    .where(eq(mhBoundless.boundlessId, boundlessId))
    .limit(1)
  if (!box || box.isRelease === 0 || box.status === 1) throw new MonopolyError('無限賞未上架')

  const [lottery] = await db
    .select({ lotteryNum: mhMonopolyLottery.lotteryNum })
    .from(mhMonopolyLottery)
    .where(and(
      eq(mhMonopolyLottery.uid, uid),
      eq(mhMonopolyLottery.monopolyId, monopoly.monopoly_id),
      eq(mhMonopolyLottery.activityId, boundlessId),
    ))
    .limit(1)
  if (!lottery || Number(lottery.lotteryNum) < num) throw new MonopolyError('免費抽獎次數不足')

  const [log] = await db
    .select({ lotteryNum: mhMonopolyLog.lotteryNum })
    .from(mhMonopolyLog)
    .where(eq(mhMonopolyLog.monopolyLogId, monopolyLogId))
    .limit(1)
  if (!log || Number(log.lotteryNum) < num) throw new MonopolyError('免費抽獎次數不足')

  const domain = await getSourceDomainName()
  const totalFen = Number(box.price) * num
  return {
    boundless_id: box.boundlessId,
    title: box.name,
    name: box.name,
    cover_pic: getFullPath(box.coverPic, domain),
    price: fenToYuan(box.price),
    num,
    total_price: fenToYuan(totalFen),
    discounts_rate: box.discountsRate,
    free_lottery_num: num, // 让预览弹层走免费抽
    user_integral: 0,
    user_box_coin: 0,
  }
}

export async function submitMonopolyBoundless(uid: number, boundlessId: number, monopolyLogId: number, num: number) {
  await assertMonopolySwitch()
  return withUserLock(uid, 5, async () => {
    const monopoly = await getActiveMonopoly()
    if (!monopoly) throw new MonopolyError('活動不存在或未開始')

    const [box] = await db
      .select()
      .from(mhBoundless)
      .where(eq(mhBoundless.boundlessId, boundlessId))
      .limit(1)
    if (!box || box.isRelease === 0 || box.status === 1) throw new MonopolyError('無限賞未上架')

    const [hasPrize] = await db
      .select({ id: mhBoundlessPrize.boundlessPrizeId })
      .from(mhBoundlessPrize)
      .where(and(eq(mhBoundlessPrize.boundlessId, boundlessId), eq(mhBoundlessPrize.status, 0)))
      .limit(1)
    if (!hasPrize) throw new MonopolyError('商品已售罄')

    const [user] = await db
      .select({
        uid: mhUser.uid,
        nickname: mhUser.nickname,
        avatar: mhUser.avatar,
        userIdentity: mhUser.userIdentity,
        code: mhUser.code,
      })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user) throw new MonopolyError('用戶不存在')

    const now = getHongKongNow()
    const originalPrice = Number(box.price) * num
    const orderNo = await generateOrderNo('B')

    return db.transaction(async (tx) => {
      const [lottery] = await tx
        .select()
        .from(mhMonopolyLottery)
        .where(and(
          eq(mhMonopolyLottery.uid, uid),
          eq(mhMonopolyLottery.monopolyId, monopoly.monopoly_id),
          eq(mhMonopolyLottery.activityId, boundlessId),
        ))
        .limit(1)
      if (!lottery || Number(lottery.lotteryNum) < num) throw new MonopolyError('免費抽獎次數不足')

      const [log] = await tx
        .select()
        .from(mhMonopolyLog)
        .where(eq(mhMonopolyLog.monopolyLogId, monopolyLogId))
        .limit(1)
      if (!log || Number(log.lotteryNum) < num) throw new MonopolyError('免費抽獎次數不足')

      const [order] = await tx.insert(mhOrder).values({
        uid,
        orderNo,
        payMode: PAY_MODE_INTEGRAL,
        masterId: boundlessId,
        isPay: IS_PAY_YES,
        payTime: now,
        originalPrice,
        realPrice: 0,
        price: 0,
        integral: 0,
        num,
        sourceId: FROM_MONOPOLY_ID,
        createTime: now,
      }).returning({ orderId: mhOrder.orderId, orderNo: mhOrder.orderNo, isPay: mhOrder.isPay })
      if (!order) throw new MonopolyError('建立訂單失敗')

      const beforeLottery = Number(lottery.lotteryNum)
      const decL = await tx
        .update(mhMonopolyLottery)
        .set({ lotteryNum: sql`${mhMonopolyLottery.lotteryNum} - ${num}`, updateTime: now })
        .where(and(
          eq(mhMonopolyLottery.lotteryId, lottery.lotteryId),
          eq(mhMonopolyLottery.uid, uid),
          sql`${mhMonopolyLottery.lotteryNum} >= ${num}`,
        ))
        .returning({ id: mhMonopolyLottery.lotteryId })
      if (decL.length === 0) throw new MonopolyError('免費抽獎次數不足')

      const decLog = await tx
        .update(mhMonopolyLog)
        .set({ lotteryNum: sql`${mhMonopolyLog.lotteryNum} - ${num}`, updateTime: now })
        .where(and(
          eq(mhMonopolyLog.monopolyLogId, monopolyLogId),
          sql`${mhMonopolyLog.lotteryNum} >= ${num}`,
        ))
        .returning({ id: mhMonopolyLog.monopolyLogId })
      if (decLog.length === 0) throw new MonopolyError('免費抽獎次數不足')

      await insertStepLog(tx, uid, beforeLottery, num, TYPE_SUB, STEP_BOUNDLESS_SUB, monopoly.monopoly_id, boundlessId)

      try {
        await notifyMonopolyBoundlessPaid(tx, order.orderId, {
          uid: user.uid,
          nickname: user.nickname,
          avatar: user.avatar,
          userIdentity: user.userIdentity,
          code: user.code,
        })
      }
      catch (e) {
        if (e instanceof MonopolyNotifyError) throw new MonopolyError(e.message)
        throw e
      }

      return {
        order_id: order.orderId,
        is_pay: order.isPay,
        pay_channel: '',
        pay_data: [],
        order_no: order.orderNo,
        price: 0,
        body: box.name,
        lottery_num: Math.abs(beforeLottery - num),
      }
    })
  })
}
