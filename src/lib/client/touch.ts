import 'server-only'
import { and, asc, count, desc, eq, inArray, lte, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhGoods,
  mhOrder,
  mhPrizeBag,
  mhTouch,
  mhTouchGame,
  mhTouchGameRecord,
  mhTouchOrder,
  mhTouchPrize,
  mhUser,
  mhUserLotteryNum,
} from '@/db/schema'
import { getUserReceiveBadgePicMap } from '@/lib/client/badge'
import { getConfigValue } from '@/lib/client/boxes'
import {
  calcDiscountPriceYuan,
  fenToYuan,
  getFullPath,
  getSourceDomainName,
} from '@/lib/client/format'
import {
  addUserExhibitionLightupRecords,
  setUserProfit,
} from '@/lib/client/limited-side-effects'
import { getHongKongNow, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

export const MAX_TOUCH_NUM = 10
export const MAX_RANDOM_NUM = 11
export const GRID_NUM = 9
export const PLAY_TYPE_TOUCH = 9
export const STATUS_NORMAL = 0
export const IS_RELEASE_HIDE = 0
export const STATUS_DELETE = 1
export const IS_END_NO = 0
export const IS_END_YES = 1
export const IS_TOUCH_NO = 0
export const IS_TOUCH_YES = 1
export const SOURCE_TOUCH = 13 // PrizeBagModel::SOURCE_TOUCH
export const GOODS_TYPE_BOX = 4
export const ACTION_STATUS_NORMAL = 0
export const ACTION_STATUS_GOODSBOX = 7

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type TouchGameRow = typeof mhTouchGame.$inferSelect

type WishItem = { wish_digit: number, icon: string }

export class TouchError extends Error {
  constructor(message: string) {
    super(message)
  }
}

function formatHongKongTime(date: Date | null): string {
  if (!date) return ''
  return toHongKongTimestamp(date).replace('T', ' ').slice(0, 19)
}

async function incrTouchHot(touchId: number, baseHot: number): Promise<number> {
  const redis = getRedis()
  const key = buildRedisKey(`box:hot:touch:${touchId}`)
  try {
    const next = await redis.incr(key)
    if (next === 1 && baseHot > 0) {
      await redis.set(key, String(baseHot + 1))
      return baseHot + 1
    }
    return Math.max(next, baseHot)
  }
  catch {
    return baseHot
  }
}

export async function getTouchWishConfig(): Promise<WishItem[]> {
  const raw = await getConfigValue('touch_wish', '[]')
  let arr: Array<{ wish_digit?: number, icon?: string }> = []
  try {
    const parsed = JSON.parse(raw || '[]') as unknown
    arr = Array.isArray(parsed) ? parsed as typeof arr : []
  }
  catch {
    arr = []
  }
  const domain = await getSourceDomainName()
  return arr.map(v => ({
    wish_digit: Number(v.wish_digit ?? 0),
    icon: getFullPath(v.icon ?? '', domain),
  }))
}

export async function getWishDigitIcon(wishDigit: number): Promise<string> {
  if (wishDigit <= 0) return ''
  const list = await getTouchWishConfig()
  const hit = list.find(v => v.wish_digit === wishDigit)
  return hit?.icon ?? ''
}

export async function getTouchDigit(touchGameId: number) {
  const touched = await db
    .select({
      touch_num: mhTouchGameRecord.touchNum,
      mark: mhTouchGameRecord.mark,
    })
    .from(mhTouchGameRecord)
    .where(and(
      eq(mhTouchGameRecord.touchGameId, touchGameId),
      eq(mhTouchGameRecord.isTouch, IS_TOUCH_YES),
    ))

  // 对齐 getTouchDigitList：按 mark 分组取 touch_num
  const byMark = new Map<string, number>()
  for (const row of touched) {
    const mark = row.mark || ''
    if (!byMark.has(mark)) byMark.set(mark, Number(row.touch_num))
  }
  const touchDigits = [...byMark.values()]
  if (touchDigits.length === 0) return []

  const wishList = await getTouchWishConfig()
  const wishMap = new Map(wishList.map(v => [v.wish_digit, v.icon]))
  const data: Array<{ touch_num: number, icon: string }> = []
  for (const touchNum of touchDigits) {
    const icon = wishMap.get(touchNum)
    if (icon != null) data.push({ touch_num: touchNum, icon })
  }
  return data
}

export function generateCardPosition(occupiedSortNums: number[] = []): number[] {
  const gridArr = Array.from({ length: GRID_NUM }, (_, i) => i + 1)
  if (occupiedSortNums.length === 0) return gridArr
  const seat = new Set(occupiedSortNums)
  return gridArr.filter(n => !seat.has(n))
}

export async function getGridList(touchGameId: number) {
  const wishList = await getTouchWishConfig()
  const wishMap = new Map(wishList.map(v => [v.wish_digit, v.icon]))
  const list = await db
    .select({
      touch_game_record_id: mhTouchGameRecord.touchGameRecordId,
      touch_game_id: mhTouchGameRecord.touchGameId,
      touch_num: mhTouchGameRecord.touchNum,
      sort_num: mhTouchGameRecord.sortNum,
    })
    .from(mhTouchGameRecord)
    .where(and(
      eq(mhTouchGameRecord.touchGameId, touchGameId),
      eq(mhTouchGameRecord.isTouch, IS_TOUCH_NO),
    ))

  return list.map(v => ({
    touch_game_record_id: Number(v.touch_game_record_id),
    touch_game_id: Number(v.touch_game_id),
    touch_num: Number(v.touch_num),
    sort_num: Number(v.sort_num),
    touch_icon: wishMap.get(Number(v.touch_num)) ?? '',
  }))
}

export function loop(length = GRID_NUM): number[] {
  const arr: number[] = []
  for (let i = 1; i <= length; i++) {
    arr.push(Math.floor(Math.random() * MAX_RANDOM_NUM) + 1) // mt_rand(1, 11)
  }
  return arr
}

export function getTouchMark(aId: number, bId: number): string {
  const min = Math.min(aId, bId)
  const max = Math.max(aId, bId)
  return `${min}-${max}`
}

// true = 对局应结束（对齐 PHP 实际分支，注释写反了）
// 事务内必须传 tx，否则读不到未提交的消牌/发牌，结束判断失真、无法发奖/表情
export async function getGameEndProgress(
  touchGameId: number,
  touchNum: number,
  cardNum: number,
  executor: Tx | typeof db = db,
): Promise<boolean> {
  if (touchNum >= MAX_TOUCH_NUM) return true

  const notTouchList = await executor
    .select({ touch_num: mhTouchGameRecord.touchNum })
    .from(mhTouchGameRecord)
    .where(and(
      eq(mhTouchGameRecord.touchGameId, touchGameId),
      eq(mhTouchGameRecord.isTouch, IS_TOUCH_NO),
    ))

  const touchNumList = notTouchList.map(v => Number(v.touch_num))
  const notTouchCount = notTouchList.length
  const touchAfterCount = new Set(touchNumList).size

  if (notTouchCount >= GRID_NUM && notTouchCount === touchAfterCount) return true
  if (cardNum <= 0 && notTouchCount === touchAfterCount) return true
  return false
}

async function generateNumber(touchId: number, num: number): Promise<number> {
  const redis = getRedis()
  const cacheKey = buildRedisKey(`touch:number:${touchId}`)
  let number = Number((await redis.get(cacheKey)) ?? NaN)
  if (!Number.isFinite(number)) {
    const [row] = await db
      .select({ sortNum: mhTouchOrder.sortNum })
      .from(mhTouchOrder)
      .where(eq(mhTouchOrder.touchId, touchId))
      .orderBy(desc(mhTouchOrder.sortNum))
      .limit(1)
    number = Number(row?.sortNum ?? 0)
    await redis.set(cacheKey, String(number))
  }
  await redis.incrby(cacheKey, num)
  return number
}

export async function dealCards(
  tx: Tx,
  touchGame: TouchGameRow,
  cardPosition: number[],
  now: Date,
  action: 'init' | 'draw' = 'init',
): Promise<{ touch_num: number, card_num: number, grid_list: Array<{
  touch_game_record_id: number
  touch_game_id: number
  touch_num: number
  touch_icon: string
  sort_num: number
}> }> {
  const wishList = await getTouchWishConfig()
  const wishMap = new Map(wishList.map(v => [v.wish_digit, v.icon]))

  let wishSucNum = 0
  const gridList: Array<{
    touch_game_record_id: number
    touch_game_id: number
    touch_num: number
    touch_icon: string
    sort_num: number
  }> = []
  const positionCount = cardPosition.length
  const length = (action === 'init' || touchGame.cardNum >= positionCount)
    ? positionCount
    : touchGame.cardNum

  let cardNum = touchGame.cardNum
  if (length > 0) {
    const cards = loop(length)
    for (let key = 0; key < cards.length; key++) {
      const num = cards[key]!
      if (touchGame.wishDigit === num) wishSucNum++

      const [rec] = await tx
        .insert(mhTouchGameRecord)
        .values({
          uid: touchGame.uid,
          touchGameId: touchGame.touchGameId,
          touchNum: num,
          sortNum: cardPosition[key]!,
          createTime: now,
        })
        .returning({ id: mhTouchGameRecord.touchGameRecordId })
      if (!rec) throw new TouchError('對碰記錄添加失敗')

      gridList.push({
        touch_game_record_id: Number(rec.id),
        touch_game_id: touchGame.touchGameId,
        touch_num: num,
        touch_icon: getFullPath(wishMap.get(num) ?? ''),
        sort_num: cardPosition[key]!,
      })
    }

    if (action === 'init') {
      if (wishSucNum > 0) {
        const updated = await tx
          .update(mhTouchGame)
          .set({
            cardNum: sql`${mhTouchGame.cardNum} + ${wishSucNum}`,
            updateTime: now,
          })
          .where(and(
            eq(mhTouchGame.touchGameId, touchGame.touchGameId),
            eq(mhTouchGame.cardNum, touchGame.cardNum),
          ))
          .returning({ id: mhTouchGame.touchGameId })
        if (!updated[0]) throw new TouchError('對碰對局更新失敗A')
        cardNum = touchGame.cardNum + wishSucNum
      }
      else {
        cardNum = touchGame.cardNum
      }
    }
    else {
      const compute = wishSucNum - length
      if (compute > 0) {
        const updated = await tx
          .update(mhTouchGame)
          .set({
            cardNum: sql`${mhTouchGame.cardNum} + ${compute}`,
            updateTime: now,
          })
          .where(and(
            eq(mhTouchGame.touchGameId, touchGame.touchGameId),
            eq(mhTouchGame.cardNum, touchGame.cardNum),
            sql`${mhTouchGame.cardNum} >= ${length}`,
          ))
          .returning({ id: mhTouchGame.touchGameId })
        if (!updated[0]) throw new TouchError('對碰對局更新失敗B')
        cardNum = touchGame.cardNum + compute
      }
      else if (compute < 0) {
        const absCompute = Math.abs(compute)
        const updated = await tx
          .update(mhTouchGame)
          .set({
            cardNum: sql`${mhTouchGame.cardNum} - ${absCompute}`,
            updateTime: now,
          })
          .where(and(
            eq(mhTouchGame.touchGameId, touchGame.touchGameId),
            eq(mhTouchGame.cardNum, touchGame.cardNum),
            sql`${mhTouchGame.cardNum} >= ${length}`,
          ))
          .returning({ id: mhTouchGame.touchGameId })
        if (!updated[0]) throw new TouchError('對碰對局更新失敗C')
        cardNum = touchGame.cardNum - absCompute
      }
      else {
        // compute===0：只把 update_time +1s，对齐 PHP strtotime("$update_time +1 second")
        const nextUpdate = touchGame.updateTime
          ? new Date(touchGame.updateTime.getTime() + 1000)
          : now
        const updated = await tx
          .update(mhTouchGame)
          .set({ updateTime: nextUpdate })
          .where(and(
            eq(mhTouchGame.touchGameId, touchGame.touchGameId),
            eq(mhTouchGame.cardNum, touchGame.cardNum),
            sql`${mhTouchGame.cardNum} >= ${length}`,
          ))
          .returning({ id: mhTouchGame.touchGameId })
        if (!updated[0]) throw new TouchError('對碰對局更新失敗D')
        cardNum = touchGame.cardNum
      }
    }
  }
  else {
    cardNum = 0
  }

  return { touch_num: touchGame.touchNum, card_num: cardNum, grid_list: gridList }
}

export type TouchPrizeResult = {
  goods_id: number
  name: string
  cover_pic: string
  price: number
  cost_price: number
  recovery_price: number
  goods_type: number
}

export async function receiveGameTouchPrize(
  tx: Tx,
  touchGame: TouchGameRow,
  touchNum: number,
): Promise<TouchPrizeResult | null> {
  const [prize] = await tx
    .select({
      touch_prize_id: mhTouchPrize.touchPrizeId,
      goods_id: mhTouchPrize.goodsId,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
    })
    .from(mhTouchPrize)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhTouchPrize.goodsId))
    .where(and(
      eq(mhTouchPrize.touchId, touchGame.touchId),
      eq(mhTouchPrize.status, STATUS_NORMAL),
      lte(mhTouchPrize.touchNum, touchNum),
    ))
    .orderBy(desc(mhTouchPrize.touchNum))
    .limit(1)

  if (!prize || prize.goods_id == null) {
    console.error('[touch] receiveGameTouchPrize 未找到賞品', { touch_game_id: touchGame.touchGameId })
    return null
  }

  const [user] = await tx
    .select({
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
      userIdentity: mhUser.userIdentity,
    })
    .from(mhUser)
    .where(eq(mhUser.uid, touchGame.uid))
    .limit(1)

  const now = getHongKongNow()
  const endOk = await tx
    .update(mhTouchGame)
    .set({ isEnd: IS_END_YES, endTime: now })
    .where(and(
      eq(mhTouchGame.touchGameId, touchGame.touchGameId),
      eq(mhTouchGame.isEnd, IS_END_NO),
    ))
    .returning({ id: mhTouchGame.touchGameId })
  if (!endOk[0]) {
    console.error('[touch] 遊戲結束狀態更新失敗', { order_id: touchGame.orderId })
    return null
  }

  const number = await generateNumber(touchGame.touchId, 1)
  await tx.insert(mhTouchOrder).values({
    orderId: touchGame.orderId,
    uid: touchGame.uid,
    nickname: user?.nickname ?? '',
    avatar: user?.avatar ?? '',
    touchId: touchGame.touchId,
    touchPrizeId: Number(prize.touch_prize_id),
    goodsId: Number(prize.goods_id),
    sortNum: number + 1,
    createTime: now,
  })

  const price = Number(prize.price ?? 0)
  const costPrice = Number(prize.cost_price ?? 0)
  const recoveryPrice = Number(prize.recovery_price ?? 0)
  const goodsType = Number(prize.goods_type ?? 0)

  await tx.insert(mhPrizeBag).values({
    uid: touchGame.uid,
    orderId: touchGame.orderId,
    goodsId: Number(prize.goods_id),
    price,
    costPrice,
    recoveryPrice,
    sourceId: SOURCE_TOUCH,
    actionStatus: goodsType === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_NORMAL,
    customData: JSON.stringify({
      touch_id: touchGame.touchId,
      touch_game_id: touchGame.touchGameId,
      touch_num: touchNum,
    }),
    createTime: now,
  })

  await setUserProfit(tx, touchGame.uid, costPrice)
  await addUserExhibitionLightupRecords(tx, [Number(prize.goods_id)], touchGame.uid)

  const redis = getRedis()
  const channel = buildRedisKey('asyncHelper')
  if (Number(user?.userIdentity ?? 0) === 0) {
    await redis.publish(channel, JSON.stringify({
      route: 'Asyn\\AlarmAysn',
      params: { action: 'loss', masterId: touchGame.orderId },
    }))
  }
  await redis.publish(channel, JSON.stringify({
    route: 'Asyn\\BadgeAsyn',
    params: {
      action: 'touch_badge',
      postData: {
        uid: touchGame.uid,
        order_id: touchGame.orderId,
        draw_price: price,
      },
    },
  }))

  const domain = await getSourceDomainName()
  return {
    goods_id: Number(prize.goods_id),
    name: prize.name ?? '',
    cover_pic: getFullPath(prize.cover_pic, domain),
    price: fenToYuan(price),
    cost_price: fenToYuan(costPrice),
    recovery_price: fenToYuan(recoveryPrice),
    goods_type: goodsType,
  }
}

async function requireReleasedTouch(touchId: number) {
  const [row] = await db.select().from(mhTouch).where(eq(mhTouch.touchId, touchId)).limit(1)
  if (!row || row.isRelease === IS_RELEASE_HIDE || row.status === STATUS_DELETE) {
    throw new TouchError('已下架')
  }
  return row
}

async function getFreeLotteryNum(uid: number, touchId: number): Promise<number> {
  if (uid < 1) return 0
  const [row] = await db
    .select({ num: mhUserLotteryNum.num })
    .from(mhUserLotteryNum)
    .where(and(
      eq(mhUserLotteryNum.uid, uid),
      eq(mhUserLotteryNum.masterId, touchId),
      eq(mhUserLotteryNum.playType, PLAY_TYPE_TOUCH),
    ))
    .limit(1)
  return Number(row?.num ?? 0)
}

async function getNotFinishedGame(uid: number, touchId: number) {
  const [row] = await db
    .select({
      touch_game_id: mhTouchGame.touchGameId,
      order_id: mhTouchGame.orderId,
      wish_digit: mhTouchGame.wishDigit,
      touch_id: mhTouchGame.touchId,
    })
    .from(mhTouchGame)
    .where(and(
      eq(mhTouchGame.uid, uid),
      eq(mhTouchGame.touchId, touchId),
      eq(mhTouchGame.isEnd, IS_END_NO),
    ))
    .orderBy(desc(mhTouchGame.touchGameId))
    .limit(1)
  return row ?? null
}

export async function getTouchDetail(touchId: number, uid = 0) {
  const touchData = await requireReleasedTouch(touchId)
  const domain = await getSourceDomainName()
  const hotValue = await incrTouchHot(touchId, Number(touchData.hotValue ?? 0))

  const priceFen = Number(touchData.price)
  const rate = Number(touchData.discountsRate ?? 0)
  const disSinglePrice = rate > 0
    ? calcDiscountPriceYuan(priceFen, rate)
    : fenToYuan(priceFen)

  let touchDigit: Array<{ touch_num: number, icon: string }> = []
  let notFinishedGame: Record<string, unknown> = {}
  if (uid > 0) {
    const unfinished = await getNotFinishedGame(uid, touchData.touchId)
    if (unfinished) {
      const wishDigit = Number(unfinished.wish_digit)
      notFinishedGame = {
        ...unfinished,
        icon: wishDigit > 0 ? await getWishDigitIcon(wishDigit) : '',
      }
      touchDigit = await getTouchDigit(Number(unfinished.touch_game_id))
    }
  }

  const prizeList = await getTouchPrizeAll(touchData.touchId, domain)

  return {
    box: {
      touch_id: touchData.touchId,
      name: touchData.name,
      cover_pic: getFullPath(touchData.coverPic, domain),
      big_pic: getFullPath(touchData.bigPic, domain),
      price: fenToYuan(priceFen),
      discounts_rate: rate,
      free_lottery_num: await getFreeLotteryNum(uid, touchData.touchId),
      hot_value: hotValue,
    },
    pay_price: {
      single_price: fenToYuan(priceFen),
      dis_single_price: disSinglePrice,
    },
    prize_list: prizeList,
    touch_wish_list: await getTouchWishConfig(),
    touch_digit: touchDigit,
    not_finished_game: notFinishedGame,
  }
}

async function getTouchPrizeAll(touchId: number, domain: string) {
  const rows = await db
    .select({
      touch_prize_id: mhTouchPrize.touchPrizeId,
      touch_num: mhTouchPrize.touchNum,
      goods_id: mhTouchPrize.goodsId,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      is_presale: mhGoods.isPresale,
      goods_type: mhGoods.goodsType,
    })
    .from(mhTouchPrize)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhTouchPrize.goodsId))
    .where(and(
      eq(mhTouchPrize.touchId, touchId),
      eq(mhTouchPrize.status, STATUS_NORMAL),
    ))
    .orderBy(asc(mhTouchPrize.touchNum))

  return rows.map(p => ({
    touch_prize_id: Number(p.touch_prize_id),
    touch_num: Number(p.touch_num),
    goods_id: Number(p.goods_id),
    name: p.name ?? '',
    cover_pic: getFullPath(p.cover_pic, domain),
    price: fenToYuan(p.price),
    cost_price: fenToYuan(p.cost_price),
    recovery_price: fenToYuan(p.recovery_price),
    is_presale: Number(p.is_presale ?? 0),
    goods_type: Number(p.goods_type ?? 0),
  }))
}

async function getLastSortNum(touchId: number): Promise<number> {
  const [row] = await db
    .select({ sort_num: mhTouchOrder.sortNum })
    .from(mhTouchOrder)
    .leftJoin(mhTouchPrize, eq(mhTouchPrize.touchPrizeId, mhTouchOrder.touchPrizeId))
    .where(eq(mhTouchOrder.touchId, touchId))
    .orderBy(desc(mhTouchOrder.sortNum))
    .limit(1)
  return Number(row?.sort_num ?? 0)
}

async function getPrevSortNum(touchId: number, touchNum: number, touchOrderId: number): Promise<number> {
  const [row] = await db
    .select({ sort_num: mhTouchOrder.sortNum })
    .from(mhTouchOrder)
    .leftJoin(mhTouchPrize, eq(mhTouchPrize.touchPrizeId, mhTouchOrder.touchPrizeId))
    .where(and(
      eq(mhTouchOrder.touchId, touchId),
      eq(mhTouchPrize.touchNum, touchNum),
      sql`${mhTouchOrder.touchOrderId} < ${touchOrderId}`,
    ))
    .orderBy(desc(mhTouchOrder.sortNum))
    .limit(1)
  return Number(row?.sort_num ?? 0)
}

export async function getPrizeGroupList(touchId: number) {
  const rows = await db.execute(sql`
    SELECT t1.uid, t1.touch_order_id, t1.nickname, t1.goods_id, t1.sort_num, t1.create_time,
           g.name, g.cover_pic, p.touch_num
    FROM mh_touch_order AS t1
    INNER JOIN (
      SELECT max(to_inner.touch_order_id) AS touch_order_id
      FROM mh_touch_order AS to_inner
      LEFT JOIN mh_touch_prize AS tp ON tp.touch_prize_id = to_inner.touch_prize_id
      WHERE to_inner.touch_id = ${touchId}
      GROUP BY tp.touch_num
    ) AS t2 ON t1.touch_order_id = t2.touch_order_id
    LEFT JOIN mh_goods AS g ON g.goods_id = t1.goods_id
    LEFT JOIN mh_touch_prize AS p ON p.touch_prize_id = t1.touch_prize_id
    ORDER BY p.touch_num DESC
  `)

  const list = (rows.rows as Array<{
    uid: number
    touch_order_id: number
    nickname: string | null
    goods_id: number
    sort_num: number
    create_time: Date | string | null
    name: string | null
    cover_pic: string | null
    touch_num: number | null
  }>)

  if (!list.length) return []

  const domain = await getSourceDomainName()
  const lastSortNum = await getLastSortNum(touchId)
  const badgeMap = await getUserReceiveBadgePicMap(list.map(v => Number(v.uid ?? 0)), domain)

  const out = []
  for (const val of list) {
    const touchNum = Number(val.touch_num ?? 0)
    const touchOrderId = Number(val.touch_order_id)
    const sortNum = Number(val.sort_num ?? 0)
    const uid = Number(val.uid ?? 0)
    const prevSortNum = await getPrevSortNum(touchId, touchNum, touchOrderId)
    const createTime = val.create_time instanceof Date
      ? val.create_time
      : (val.create_time ? new Date(val.create_time) : null)
    out.push({
      uid,
      touch_order_id: touchOrderId,
      nickname: val.nickname || '',
      goods_id: Number(val.goods_id ?? 0),
      sort_num: sortNum,
      create_time: formatHongKongTime(createTime),
      name: val.name || '',
      cover_pic: getFullPath(val.cover_pic || '', domain),
      touch_num: touchNum,
      badge_pic: badgeMap.get(uid) || '',
      prev_interval: Math.abs(sortNum - prevSortNum),
      last_interval: Math.abs(lastSortNum - sortNum),
    })
  }
  return out
}

export async function getPrizeList(params: {
  page: number
  pageSize: number
  touchId: number
  touchNum?: number
  scale?: number
}) {
  const page = Math.max(1, params.page)
  const pageSize = Math.min(Math.max(10, params.pageSize), 50)
  const touchNum = params.touchNum ?? -1
  const scale = params.scale ?? 0

  const conditions = [eq(mhTouchOrder.touchId, params.touchId)]
  if (scale > 0) conditions.push(sql`${mhTouchOrder.touchOrderId} <= ${scale}`)
  if (touchNum >= 0) conditions.push(eq(mhTouchPrize.touchNum, touchNum))
  const where = and(...conditions)

  const [totalRow] = await db
    .select({ total: count() })
    .from(mhTouchOrder)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhTouchOrder.goodsId))
    .leftJoin(mhTouchPrize, eq(mhTouchPrize.touchPrizeId, mhTouchOrder.touchPrizeId))
    .where(where)

  const rows = await db
    .select({
      uid: mhTouchOrder.uid,
      touch_order_id: mhTouchOrder.touchOrderId,
      nickname: mhTouchOrder.nickname,
      avatar: mhTouchOrder.avatar,
      goods_id: mhTouchOrder.goodsId,
      sort_num: mhTouchOrder.sortNum,
      create_time: mhTouchOrder.createTime,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      touch_num: mhTouchPrize.touchNum,
    })
    .from(mhTouchOrder)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhTouchOrder.goodsId))
    .leftJoin(mhTouchPrize, eq(mhTouchPrize.touchPrizeId, mhTouchOrder.touchPrizeId))
    .where(where)
    .orderBy(desc(mhTouchOrder.touchOrderId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  if (!rows.length) {
    return { total: Number(totalRow?.total ?? 0), list: [] }
  }

  const domain = await getSourceDomainName()
  const lastSortNum = await getLastSortNum(params.touchId)
  const badgeMap = await getUserReceiveBadgePicMap(rows.map(v => Number(v.uid ?? 0)), domain)

  const list = []
  for (const val of rows) {
    const tn = Number(val.touch_num ?? 0)
    const sortNum = Number(val.sort_num ?? 0)
    const uid = Number(val.uid ?? 0)
    const touchOrderId = Number(val.touch_order_id)
    const prevSortNum = await getPrevSortNum(params.touchId, tn, touchOrderId)
    list.push({
      uid,
      touch_order_id: touchOrderId,
      nickname: val.nickname || '',
      avatar: getFullPath(val.avatar || '', domain),
      goods_id: Number(val.goods_id ?? 0),
      sort_num: sortNum,
      create_time: formatHongKongTime(val.create_time),
      name: val.name || '',
      cover_pic: getFullPath(val.cover_pic || '', domain),
      touch_num: tn,
      badge_pic: badgeMap.get(uid) || '',
      prev_interval: Math.abs(sortNum - prevSortNum),
      last_interval: Math.abs(lastSortNum - sortNum),
    })
  }

  return {
    total: Number(totalRow?.total ?? 0),
    list,
  }
}

export async function initGame(uid: number, orderId: number, wishDigit: number) {
  if (!Number.isInteger(wishDigit) || wishDigit < 1 || wishDigit > MAX_RANDOM_NUM) {
    throw new TouchError('許願數字參數錯誤')
  }

  const [orderData] = await db.select().from(mhOrder).where(eq(mhOrder.orderId, orderId)).limit(1)
  if (!orderData) throw new TouchError('訂單未找到')
  if (orderData.isPay === 0) throw new TouchError('訂單未支付')
  if (orderData.uid !== uid) throw new TouchError('非法請求')

  await requireReleasedTouch(orderData.masterId)

  const redis = getRedis()
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 5)
  else throw new TouchError('操作頻繁，請稍後重試')

  try {
    const [touchGameModel] = await db
      .select()
      .from(mhTouchGame)
      .where(eq(mhTouchGame.orderId, orderData.orderId))
      .limit(1)
    if (!touchGameModel) throw new TouchError('未找到對局')
    if (touchGameModel.isEnd === IS_END_YES) throw new TouchError('遊戲已結束')
    if (touchGameModel.wishDigit > 0 && touchGameModel.wishDigit !== wishDigit) {
      throw new TouchError('非法請求')
    }

    if (touchGameModel.wishDigit > 0) {
      const gameProgress = await getGameEndProgress(
        touchGameModel.touchGameId,
        touchGameModel.touchNum,
        touchGameModel.cardNum,
      )
      let touchPrize: TouchPrizeResult | Record<string, never> = {}
      if (gameProgress) {
        touchPrize = await db.transaction(async (tx) => {
          const prize = await receiveGameTouchPrize(tx, touchGameModel, touchGameModel.touchNum)
          if (!prize) throw new TouchError('對碰獎勵領取失敗')
          return prize
        })
      }
      return {
        touch_game_id: touchGameModel.touchGameId,
        touch_num: touchGameModel.touchNum,
        card_num: touchGameModel.cardNum,
        game_progress: gameProgress ? 1 : 0,
        touch_prize: touchPrize,
        grid_list: await getGridList(touchGameModel.touchGameId),
      }
    }

    const now = getHongKongNow()
    const cardPosition = generateCardPosition()

    return await db.transaction(async (tx) => {
      const updated = await tx
        .update(mhTouchGame)
        .set({ wishDigit, updateTime: now })
        .where(eq(mhTouchGame.touchGameId, touchGameModel.touchGameId))
        .returning()
      if (!updated[0]) throw new TouchError('建立訂單失敗')

      const game = { ...touchGameModel, wishDigit, updateTime: now }
      const data = await dealCards(tx, game, cardPosition, now, 'init')
      const gameProgress = await getGameEndProgress(
        touchGameModel.touchGameId,
        data.touch_num,
        data.card_num,
        tx,
      )
      let touchPrize: TouchPrizeResult | Record<string, never> = {}
      if (gameProgress) {
        const prize = await receiveGameTouchPrize(tx, game, data.touch_num)
        if (!prize) throw new TouchError('對碰獎勵領取失敗')
        touchPrize = prize
      }

      return {
        ...data,
        touch_game_id: touchGameModel.touchGameId,
        game_progress: gameProgress ? 1 : 0,
        touch_prize: touchPrize,
      }
    })
  }
  finally {
    await redis.del(lockKey)
  }
}

export async function dispel(uid: number, aId: number, bId: number) {
  if (aId === bId) throw new TouchError('非法請求')

  const [aTouch] = await db
    .select()
    .from(mhTouchGameRecord)
    .where(and(
      eq(mhTouchGameRecord.touchGameRecordId, aId),
      eq(mhTouchGameRecord.uid, uid),
      eq(mhTouchGameRecord.isTouch, IS_TOUCH_NO),
    ))
    .limit(1)
  if (!aTouch) throw new TouchError('未找到對碰卡片')

  const [bTouch] = await db
    .select()
    .from(mhTouchGameRecord)
    .where(and(
      eq(mhTouchGameRecord.touchGameRecordId, bId),
      eq(mhTouchGameRecord.uid, uid),
      eq(mhTouchGameRecord.isTouch, IS_TOUCH_NO),
    ))
    .limit(1)
  if (!bTouch) throw new TouchError('未找到對碰卡片')

  if (aTouch.touchGameId !== bTouch.touchGameId || aTouch.touchNum !== bTouch.touchNum) {
    throw new TouchError('卡片不匹配')
  }

  const [touchGame] = await db
    .select()
    .from(mhTouchGame)
    .where(eq(mhTouchGame.touchGameId, aTouch.touchGameId))
    .limit(1)
  if (!touchGame) throw new TouchError('未找到對局')
  if (touchGame.isEnd === IS_END_YES) throw new TouchError('遊戲已結束')

  const redis = getRedis()
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 5)
  else throw new TouchError('操作頻繁，請稍後重試')

  try {
    const now = getHongKongNow()
    const mark = getTouchMark(aId, bId)

    return await db.transaction(async (tx) => {
      const upRecord = await tx
        .update(mhTouchGameRecord)
        .set({ isTouch: IS_TOUCH_YES, mark, updateTime: now })
        .where(and(
          inArray(mhTouchGameRecord.touchGameRecordId, [aId, bId]),
          eq(mhTouchGameRecord.isTouch, IS_TOUCH_NO),
        ))
        .returning({ id: mhTouchGameRecord.touchGameRecordId })
      if (upRecord.length < 2) throw new TouchError('對碰記錄更新失敗')

      const touchNum = touchGame.touchNum + 1
      const cardNum = touchGame.cardNum + 1
      const upGame = await tx
        .update(mhTouchGame)
        .set({ touchNum, cardNum, updateTime: now })
        .where(and(
          eq(mhTouchGame.touchGameId, touchGame.touchGameId),
          eq(mhTouchGame.isEnd, IS_END_NO),
          eq(mhTouchGame.touchNum, touchGame.touchNum),
          eq(mhTouchGame.cardNum, touchGame.cardNum),
        ))
        .returning({ id: mhTouchGame.touchGameId })
      if (!upGame[0]) throw new TouchError('對碰對局更新失敗')

      const gameProgress = await getGameEndProgress(aTouch.touchGameId, touchNum, cardNum, tx)
      let touchPrize: TouchPrizeResult | Record<string, never> = {}
      if (gameProgress) {
        const prize = await receiveGameTouchPrize(tx, touchGame, touchNum)
        if (!prize) throw new TouchError('對碰獎勵領取失敗')
        touchPrize = prize
      }

      return {
        touch_game_id: touchGame.touchGameId,
        game_progress: gameProgress ? 1 : 0,
        touch_num: touchNum,
        card_num: cardNum,
        touch_prize: touchPrize,
      }
    })
  }
  finally {
    await redis.del(lockKey)
  }
}

export async function drawCards(uid: number, touchGameId: number) {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 5)
  else throw new TouchError('操作頻繁，請稍後重試')

  try {
    const [touchGameModel] = await db
      .select()
      .from(mhTouchGame)
      .where(and(
        eq(mhTouchGame.touchGameId, touchGameId),
        eq(mhTouchGame.uid, uid),
      ))
      .limit(1)
    if (!touchGameModel) throw new TouchError('未找到對局')
    if (touchGameModel.isEnd === IS_END_YES) throw new TouchError('遊戲已結束')

    const occupied = await db
      .select({ sort_num: mhTouchGameRecord.sortNum })
      .from(mhTouchGameRecord)
      .where(and(
        eq(mhTouchGameRecord.touchGameId, touchGameModel.touchGameId),
        eq(mhTouchGameRecord.isTouch, IS_TOUCH_NO),
      ))
    const cardPosition = generateCardPosition(occupied.map(v => Number(v.sort_num)))
    if (cardPosition.length === 0) throw new TouchError('沒有空宮格')

    const now = getHongKongNow()
    return await db.transaction(async (tx) => {
      const data = await dealCards(tx, touchGameModel, cardPosition, now, 'draw')
      const gameProgress = await getGameEndProgress(
        touchGameModel.touchGameId,
        data.touch_num,
        data.card_num,
        tx,
      )
      let touchPrize: TouchPrizeResult | Record<string, never> = {}
      if (gameProgress) {
        // KEEP BUG: 用旧 game.touch_num，不用 data.touch_num（对齐 PHP drawCards）
        const prize = await receiveGameTouchPrize(tx, touchGameModel, touchGameModel.touchNum)
        if (!prize) throw new TouchError('對碰獎勵領取失敗')
        touchPrize = prize
      }

      return {
        ...data,
        game_progress: gameProgress ? 1 : 0,
        touch_prize: touchPrize,
      }
    })
  }
  finally {
    await redis.del(lockKey)
  }
}
