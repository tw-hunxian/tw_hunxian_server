import 'server-only'
import { and, asc, count, desc, eq, gt, inArray, lte, lt, sql, sum } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoutique,
  mhBoutiqueWinningLotteryAnimation,
  mhGoods,
  mhLimited,
  mhLimitedAssociation,
  mhLimitedBox,
  mhLimitedOrder,
  mhLimitedPrize,
  mhUser,
} from '@/db/schema'
import { calcDiscountPriceYuan, fenToYuan, getFullPath, getSourceDomainName, intToPercentage } from '@/lib/client/format'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

// 时间统一按香港墙钟输出为 YYYY-MM-DD HH:mm:ss（与 message.ts 一致）
function formatHongKongTime(date: Date | null): string {
  if (!date) return ''
  return date.toLocaleString('sv-SE', { timeZone: 'Asia/Hong_Kong' })
}

const IS_RELEASE_HIDE = 0
const STATUS_DELETE = 1
const BOUTIQUE_KEY_LIMITED = 'limited'

export class LimitedError extends Error {
  constructor(message: string) {
    super(message)
  }
}

async function incrLimitedHot(limitedId: number, baseHot: number): Promise<number> {
  // 简化对齐 BoxHotValue::incr：Redis 计数，读不到则回落库值
  const redis = getRedis()
  const key = buildRedisKey(`box:hot:limited:${limitedId}`)
  const next = await redis.incr(key)
  if (next === 1 && baseHot > 0) {
    await redis.set(key, String(baseHot + 1))
    return baseHot + 1
  }
  return Math.max(next, baseHot)
}

export async function getLimitedLevels() {
  // 对齐 BoutiqueModel::getLevelCategoryAll($key, true)：等级在 mh_boutique，动画在子表随机一条
  const rows = await db
    .select({
      boutique_id: mhBoutique.boutiqueId,
      level_key: mhBoutique.levelKey,
      level_name: mhBoutique.levelName,
    })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_LIMITED))
    .orderBy(asc(mhBoutique.boutiqueId))

  if (rows.length === 0) return []

  const animRows = await db
    .select({
      boutique_id: mhBoutiqueWinningLotteryAnimation.boutiqueId,
      animation_url: mhBoutiqueWinningLotteryAnimation.animationUrl,
    })
    .from(mhBoutiqueWinningLotteryAnimation)
    .where(inArray(
      mhBoutiqueWinningLotteryAnimation.boutiqueId,
      rows.map(r => r.boutique_id),
    ))
    .orderBy(sql`random()`)

  const animMap = new Map<number, string>()
  for (const a of animRows) {
    if (!animMap.has(a.boutique_id)) animMap.set(a.boutique_id, a.animation_url || '')
  }

  return rows.map(r => ({
    level_key: r.level_key,
    level_name: r.level_name,
    animation_url: animMap.get(r.boutique_id) ?? '',
  }))
}

async function requireReleasedLimited(limitedId: number) {
  const [row] = await db.select().from(mhLimited).where(eq(mhLimited.limitedId, limitedId)).limit(1)
  if (!row || row.isRelease === IS_RELEASE_HIDE || row.status === STATUS_DELETE) {
    throw new LimitedError('一番賞未上架')
  }
  return row
}

// GET detail — 对齐 LimitedController::detail（wish/免费抽第一批先返回 0）
export async function getLimitedDetail(limitedId: number) {
  const limited = await requireReleasedLimited(limitedId)
  const domain = await getSourceDomainName()
  const hotValue = await incrLimitedHot(limitedId, Number(limited.hotValue ?? 0))

  const priceFen = Number(limited.price)
  const rate = Number(limited.discountsRate ?? 0)
  const disSingle = rate > 0 ? calcDiscountPriceYuan(priceFen, rate) : fenToYuan(priceFen)

  const levels = await getLimitedLevels()
  const prizeRows = await db
    .select({
      limited_prize_id: mhLimitedPrize.limitedPrizeId,
      goods_id: mhLimitedPrize.goodsId,
      level: mhLimitedPrize.level,
      probability: mhLimitedPrize.probability,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
      is_presale: mhGoods.isPresale,
    })
    .from(mhLimitedPrize)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhLimitedPrize.goodsId))
    .where(eq(mhLimitedPrize.limitedId, limitedId))
    .orderBy(desc(mhGoods.price), asc(mhLimitedPrize.limitedPrizeId))

  const levelMap = new Map<number, {
    level_key: number
    level_name: string
    probability: number
    prize_list: unknown[]
  }>()
  for (const lv of levels) {
    levelMap.set(lv.level_key, {
      level_key: lv.level_key,
      level_name: lv.level_name,
      probability: 0,
      prize_list: [],
    })
  }

  for (const prize of prizeRows) {
    const bucket = levelMap.get(Number(prize.level))
    if (!bucket) continue
    const pct = intToPercentage(prize.probability)
    bucket.probability = Number((bucket.probability + pct).toFixed(3))
    bucket.prize_list.push({
      limited_prize_id: prize.limited_prize_id,
      goods_id: prize.goods_id,
      level: prize.level,
      probability: pct,
      name: prize.name ?? '',
      cover_pic: getFullPath(prize.cover_pic, domain),
      price: fenToYuan(prize.price),
      cost_price: fenToYuan(prize.cost_price),
      recovery_price: fenToYuan(prize.recovery_price),
      goods_type: prize.goods_type,
      is_presale: prize.is_presale,
    })
  }

  return {
    box: {
      limited_id: limited.limitedId,
      name: limited.name,
      cover_pic: getFullPath(limited.coverPic, domain),
      big_pic: getFullPath(limited.bigPic, domain),
      price: fenToYuan(priceFen),
      discounts_rate: rate,
      hot_value: hotValue,
      free_lottery_num: 0,
      is_wish_exhibition: false,
      select_goods_total: 0,
      light_up_num: 0,
    },
    pay_price: {
      single_price: fenToYuan(priceFen),
      dis_single_price: disSingle,
      three_price: fenToYuan(priceFen * 3),
      dis_three_price: Number((disSingle * 3).toFixed(2)),
      five_price: fenToYuan(priceFen * 5),
      dis_five_price: Number((disSingle * 5).toFixed(2)),
      ten_price: fenToYuan(priceFen * 10),
      dis_ten_price: Number((disSingle * 10).toFixed(2)),
    },
    level_prize_list: Array.from(levelMap.values()),
  }
}

// GET boxList
export async function getLimitedBoxList(limitedId: number) {
  const limited = await requireReleasedLimited(limitedId)
  const domain = await getSourceDomainName()
  const boxes = await db
    .select()
    .from(mhLimitedBox)
    .where(eq(mhLimitedBox.limitedId, limitedId))
    .orderBy(asc(mhLimitedBox.boxNum))

  const list = []
  for (const box of boxes) {
    const [stockData] = await db
      .select({
        num: sum(mhLimitedAssociation.num),
        stock: sum(mhLimitedAssociation.stock),
      })
      .from(mhLimitedAssociation)
      .where(and(
        eq(mhLimitedAssociation.limitedId, limitedId),
        eq(mhLimitedAssociation.limitedBoxId, box.limitedBoxId),
      ))
    list.push({
      limited_box_id: box.limitedBoxId,
      name: limited.name,
      cover_pic: getFullPath(limited.coverPic, domain),
      box_num: box.boxNum,
      is_finish: box.isFinish,
      total_num: Number(stockData?.num ?? 0),
      stock: Number(stockData?.stock ?? 0),
    })
  }
  return list
}

type SpecialJson = {
  goods_id: number
  num: number
  level: number
  send_status?: number
}

function parseSpecial(raw: string | null | undefined): SpecialJson | SpecialJson[] | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as SpecialJson | SpecialJson[]
  }
  catch {
    return null
  }
}

// GET boxDetail — 对齐 LimitedService::boxDetailHandle（特殊赏展示）
export async function getLimitedBoxDetail(limitedBoxId: number) {
  const [box] = await db.select().from(mhLimitedBox).where(eq(mhLimitedBox.limitedBoxId, limitedBoxId)).limit(1)
  if (!box) throw new LimitedError('一番賞未上架')
  const limited = await requireReleasedLimited(box.limitedId)
  const domain = await getSourceDomainName()

  const specialPrizeList: Array<{
    goods_id: number
    num: number
    level: number
    stock: number
    probability: number
    name: string
    cover_pic: string
    price: number
    is_presale: number
    goods_type: number
  }> = []

  async function pushSpecial(item: SpecialJson) {
    const [goods] = await db
      .select({
        goods_id: mhGoods.goodsId,
        name: mhGoods.name,
        cover_pic: mhGoods.coverPic,
        price: mhGoods.price,
        is_presale: mhGoods.isPresale,
        goods_type: mhGoods.goodsType,
      })
      .from(mhGoods)
      .where(eq(mhGoods.goodsId, item.goods_id))
      .limit(1)
    if (!goods) return
    specialPrizeList.push({
      goods_id: goods.goods_id,
      num: item.num,
      level: item.level,
      stock: (item.send_status ?? 0) > 0 ? 0 : item.num,
      probability: 0,
      name: goods.name,
      cover_pic: goods.cover_pic,
      price: Number(goods.price),
      is_presale: goods.is_presale,
      goods_type: goods.goods_type,
    })
  }

  const globalRaw = parseSpecial(box.globalData)
  if (Array.isArray(globalRaw)) {
    for (const g of globalRaw) await pushSpecial(g)
  }
  const first = parseSpecial(box.firstData)
  if (first && !Array.isArray(first)) await pushSpecial(first)
  const last = parseSpecial(box.lastData)
  if (last && !Array.isArray(last)) await pushSpecial(last)
  const pressure = parseSpecial(box.pressureData)
  if (pressure && !Array.isArray(pressure)) await pushSpecial(pressure)

  specialPrizeList.sort((a, b) => b.level - a.level || b.price - a.price)

  const ordinary = await db
    .select({
      num: mhLimitedAssociation.num,
      stock: mhLimitedAssociation.stock,
      goods_id: mhLimitedPrize.goodsId,
      level: mhLimitedPrize.level,
      probability: mhLimitedPrize.probability,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      is_presale: mhGoods.isPresale,
      goods_type: mhGoods.goodsType,
    })
    .from(mhLimitedAssociation)
    .leftJoin(mhLimitedPrize, eq(mhLimitedPrize.limitedPrizeId, mhLimitedAssociation.limitedPrizeId))
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhLimitedPrize.goodsId))
    .where(and(
      eq(mhLimitedAssociation.limitedId, box.limitedId),
      eq(mhLimitedAssociation.limitedBoxId, box.limitedBoxId),
    ))

  let totalNum = 0
  let stock = 0
  const ordinaryPrizeList = ordinary.map((item) => {
    totalNum += Number(item.num ?? 0)
    stock += Number(item.stock ?? 0)
    return {
      goods_id: Number(item.goods_id ?? 0),
      num: Number(item.num ?? 0),
      level: Number(item.level ?? 0),
      stock: Number(item.stock ?? 0),
      probability: Number(item.probability ?? 0),
      name: item.name ?? '',
      cover_pic: item.cover_pic ?? '',
      price: Number(item.price ?? 0),
      is_presale: Number(item.is_presale ?? 0),
      goods_type: Number(item.goods_type ?? 0),
    }
  })

  const prizeList = [...specialPrizeList, ...ordinaryPrizeList]
  const levels = await getLimitedLevels()
  const levelMap = new Map<number, {
    level_key: number
    level_name: string
    probability: number
    prize_list: unknown[]
  }>()
  for (const lv of levels) {
    levelMap.set(lv.level_key, {
      level_key: lv.level_key,
      level_name: lv.level_name,
      probability: 0,
      prize_list: [],
    })
  }

  for (const prize of prizeList) {
    const bucket = levelMap.get(Number(prize.level))
    if (!bucket) continue
    const pct = intToPercentage(prize.probability)
    bucket.probability = Number((Number(bucket.probability) + pct).toFixed(3))
    bucket.prize_list.push({
      ...prize,
      price: fenToYuan(prize.price),
      cover_pic: getFullPath(prize.cover_pic, domain),
      probability: pct,
    })
  }

  const sorted = Array.from(levelMap.entries()).sort((a, b) => b[0] - a[0]).map(([, v]) => v)

  let prevId = 0
  let nextId = 0
  if (box.boxNum > 1) {
    const [prev] = await db
      .select({ id: mhLimitedBox.limitedBoxId })
      .from(mhLimitedBox)
      .where(and(eq(mhLimitedBox.limitedId, box.limitedId), lt(mhLimitedBox.boxNum, box.boxNum)))
      .orderBy(desc(mhLimitedBox.boxNum))
      .limit(1)
    prevId = prev?.id ?? 0
  }
  if (limited.num > box.boxNum) {
    const [next] = await db
      .select({ id: mhLimitedBox.limitedBoxId })
      .from(mhLimitedBox)
      .where(and(eq(mhLimitedBox.limitedId, box.limitedId), gt(mhLimitedBox.boxNum, box.boxNum)))
      .orderBy(asc(mhLimitedBox.boxNum))
      .limit(1)
    nextId = next?.id ?? 0
  }

  return {
    box: {
      total_box_num: limited.num,
      box_num: box.boxNum,
      total_num: totalNum,
      stock,
      prev_limited_box_id: prevId,
      next_limited_box_id: nextId,
      limited_box_id: box.limitedBoxId,
      limited_id: box.limitedId,
      is_finish: box.isFinish,
    },
    prize_list: sorted,
  }
}

export type LimitedPrizeRecordItem = {
  avatar: string
  cover_pic: string
  create_time: string
  goods_id: number
  level: number
  level_name: string
  limited_order_id: number
  name: string
  nickname: string
  sort_num: number
  badge_pic: string
}

// GET getPrizeList — 对齐 LimitedOrderModel::getPrizeList + LimitedService::prizeListHandle
export async function getLimitedPrizeList(params: {
  page: number
  pageSize: number
  limitedId: number
  limitedBoxId?: number
  scale?: number
}) {
  const page = Math.max(1, params.page)
  const pageSize = Math.min(Math.max(1, params.pageSize), 50)
  const limitedBoxId = params.limitedBoxId ?? 0
  const scale = params.scale ?? 0

  const conditions = [eq(mhLimitedOrder.limitedId, params.limitedId)]
  if (limitedBoxId > 0) conditions.push(eq(mhLimitedOrder.limitedBoxId, limitedBoxId))
  if (scale > 0) conditions.push(lte(mhLimitedOrder.limitedOrderId, scale))

  const where = and(...conditions)

  const [totalRow] = await db
    .select({ total: count() })
    .from(mhLimitedOrder)
    .where(where)

  const rows = await db
    .select({
      uid: mhLimitedOrder.uid,
      limited_order_id: mhLimitedOrder.limitedOrderId,
      nickname: mhLimitedOrder.nickname,
      avatar: mhLimitedOrder.avatar,
      goods_id: mhLimitedOrder.goodsId,
      sort_num: mhLimitedOrder.sortNum,
      create_time: mhLimitedOrder.createTime,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      level: mhLimitedOrder.level,
    })
    .from(mhLimitedOrder)
    .leftJoin(mhLimitedPrize, eq(mhLimitedPrize.limitedPrizeId, mhLimitedOrder.limitedPrizeId)) // 对齐旧 join，筛选未用 prize 字段
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhLimitedOrder.goodsId))
    .leftJoin(mhUser, eq(mhUser.uid, mhLimitedOrder.uid)) // 对齐旧 join vip_level，handle 未用
    .where(where)
    .orderBy(desc(mhLimitedOrder.limitedOrderId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  const levels = await getLimitedLevels()
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))
  const domain = await getSourceDomainName()

  const list: LimitedPrizeRecordItem[] = rows.map((val) => ({
    avatar: getFullPath(val.avatar || '', domain),
    cover_pic: getFullPath(val.cover_pic || '', domain),
    create_time: formatHongKongTime(val.create_time),
    goods_id: Number(val.goods_id || 0),
    level: Number(val.level || 0),
    level_name: levelMap.get(Number(val.level || 0)) ?? '未知',
    limited_order_id: Number(val.limited_order_id),
    name: val.name || '',
    nickname: val.nickname || '',
    sort_num: Number(val.sort_num || 0),
    badge_pic: '', // 勋章表未迁，对齐 userInfo 暂空
  }))

  return {
    total: Number(totalRow?.total ?? 0),
    list,
  }
}
