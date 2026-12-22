import 'server-only'
import { and, asc, count, desc, eq, lt, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoutique,
  mhCasing,
  mhCasingOrder,
  mhCasingPrize,
  mhGoods,
  mhUser,
  mhUserLotteryNum,
} from '@/db/schema'
import { getUserReceiveBadgePicMap } from '@/lib/client/badge'
import {
  calcDiscountPriceYuan,
  fenToYuan,
  getFullPath,
  getSourceDomainName,
  intToPercentage,
} from '@/lib/client/format'
import { toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

function formatHongKongTime(date: Date | null): string {
  if (!date) return ''
  return toHongKongTimestamp(date).replace('T', ' ').slice(0, 19) // YYYY-MM-DD HH:mm:ss，对齐旧 MySQL datetime
}

const IS_RELEASE_HIDE = 0
const STATUS_DELETE = 1
const STATUS_NORMAL = 0
const BOUTIQUE_KEY_CASING = 'casing'
const PLAY_TYPE_CASING = 6 // UserLotteryNumModel::PLAY_TYPE_CASING
const IS_UNBOX_YES = 1

export class CasingError extends Error {
  constructor(message: string) {
    super(message)
  }
}

async function incrCasingHot(casingId: number, baseHot: number): Promise<number> {
  const redis = getRedis()
  const key = buildRedisKey(`box:hot:casing:${casingId}`)
  try {
    const next = await redis.incr(key)
    if (next === 1 && baseHot > 0) {
      await redis.set(key, String(baseHot + 1))
      return baseHot + 1
    }
    return Math.max(next, baseHot)
  } catch {
    return baseHot
  }
}

export async function getCasingLevels() {
  const rows = await db
    .select({
      boutique_id: mhBoutique.boutiqueId,
      level_key: mhBoutique.levelKey,
      level_name: mhBoutique.levelName,
    })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_CASING))
    .orderBy(asc(mhBoutique.boutiqueId))

  return rows.map(r => ({
    level_key: r.level_key,
    level_name: r.level_name,
  }))
}

async function requireReleasedCasing(casingId: number) {
  const [row] = await db.select().from(mhCasing).where(eq(mhCasing.casingId, casingId)).limit(1)
  if (!row || row.isRelease === IS_RELEASE_HIDE || row.status === STATUS_DELETE) {
    throw new CasingError('盒中盒未上架')
  }
  return row
}

async function getFreeLotteryNum(uid: number, casingId: number): Promise<number> {
  if (uid < 1) return 0
  const [row] = await db
    .select({ num: mhUserLotteryNum.num })
    .from(mhUserLotteryNum)
    .where(and(
      eq(mhUserLotteryNum.uid, uid),
      eq(mhUserLotteryNum.masterId, casingId),
      eq(mhUserLotteryNum.playType, PLAY_TYPE_CASING),
    ))
    .limit(1)
  return Number(row?.num ?? 0)
}

// 对齐 CasingPrizeModel::getCasingPrizeAll：商品 ∪ 嵌套箱子
async function getCasingPrizeAll(casingId: number) {
  const rows = await db.execute(sql`
    SELECT p.casing_prize_id, p.attr_type, p.attr_value, p.level, p.probability,
           0 AS goods_id, b.name, b.cover_pic, 0 AS price, 0 AS is_presale, 0 AS goods_type, b.casing_box_id
    FROM mh_casing_prize AS p
    LEFT JOIN mh_casing_box AS b ON b.casing_box_id = p.attr_value
    WHERE p.casing_id = ${casingId} AND p.attr_type = 2 AND p.status = ${STATUS_NORMAL} AND b.status = ${STATUS_NORMAL}
    UNION ALL
    SELECT p.casing_prize_id, p.attr_type, p.attr_value, p.level, p.probability,
           g.goods_id, g.name, g.cover_pic, g.price, g.is_presale, g.goods_type, 0 AS casing_box_id
    FROM mh_casing_prize AS p
    LEFT JOIN mh_goods AS g ON g.goods_id = p.attr_value
    WHERE p.casing_id = ${casingId} AND p.attr_type = 1 AND p.status = ${STATUS_NORMAL}
  `)

  return (rows.rows as Array<{
    casing_prize_id: number
    attr_type: number
    attr_value: number
    level: number
    probability: number
    goods_id: number | null
    name: string | null
    cover_pic: string | null
    price: number | null
    is_presale: number | null
    goods_type: number | null
    casing_box_id: number | null
  }>)
}

// GET detail — 对齐 CasingController::detail
export async function getCasingDetail(casingId: number, uid = 0) {
  const box = await requireReleasedCasing(casingId)
  const domain = await getSourceDomainName()
  const hotValue = await incrCasingHot(casingId, Number(box.hotValue ?? 0))

  const priceFen = Number(box.price)
  const rate = Number(box.discountsRate ?? 0)
  // 有折扣：折后单价再乘连抽；无折扣：全部 dis_* 走 fenToYuan（对齐旧 CasingController，不用 ceil）
  const disSingle = rate > 0 ? calcDiscountPriceYuan(priceFen, rate) : fenToYuan(priceFen)
  const disThree = rate > 0 ? Number((disSingle * 3).toFixed(2)) : fenToYuan(priceFen * 3)
  const disTen = rate > 0 ? Number((disSingle * 10).toFixed(2)) : fenToYuan(priceFen * 10)
  const disThirty = rate > 0 ? Number((disSingle * 30).toFixed(2)) : fenToYuan(priceFen * 30)

  const levels = await getCasingLevels()
  const prizeRows = await getCasingPrizeAll(casingId)
  // attr_type DESC → probability ASC → price DESC（对齐 CasingService::getLevelPrizeList）
  prizeRows.sort((a, b) => {
    const at = Number(b.attr_type) - Number(a.attr_type)
    if (at !== 0) return at
    const pb = Number(a.probability) - Number(b.probability)
    if (pb !== 0) return pb
    return Number(b.price ?? 0) - Number(a.price ?? 0)
  })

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
      casing_prize_id: Number(prize.casing_prize_id),
      attr_type: Number(prize.attr_type),
      attr_value: Number(prize.attr_value),
      level: Number(prize.level),
      probability: pct,
      goods_id: Number(prize.goods_id ?? 0),
      name: prize.name ?? '',
      cover_pic: getFullPath(prize.cover_pic, domain),
      price: fenToYuan(prize.price),
      is_presale: Number(prize.is_presale ?? 0),
      goods_type: Number(prize.goods_type ?? 0),
      casing_box_id: Number(prize.casing_box_id ?? 0),
    })
  }

  return {
    box: {
      casing_id: box.casingId,
      name: box.name,
      cover_pic: getFullPath(box.coverPic, domain),
      big_pic: getFullPath(box.bigPic, domain),
      price: fenToYuan(priceFen),
      discounts_rate: rate,
      hot_value: hotValue,
      free_lottery_num: await getFreeLotteryNum(uid, casingId),
    },
    pay_price: {
      single_price: fenToYuan(priceFen),
      dis_single_price: disSingle,
      three_price: fenToYuan(priceFen * 3),
      dis_three_price: disThree,
      ten_price: fenToYuan(priceFen * 10),
      dis_ten_price: disTen,
      thirty_price: fenToYuan(priceFen * 30),
      dis_thirty_price: disThirty,
    },
    level_prize_list: Array.from(levelMap.values()),
  }
}

async function getLastSortNum(casingId: number): Promise<number> {
  const [row] = await db
    .select({ sort_num: mhCasingOrder.sortNum })
    .from(mhCasingOrder)
    .leftJoin(mhCasingPrize, eq(mhCasingPrize.casingPrizeId, mhCasingOrder.casingPrizeId))
    .where(eq(mhCasingOrder.casingId, casingId))
    .orderBy(desc(mhCasingOrder.sortNum))
    .limit(1)
  return Number(row?.sort_num ?? 0)
}

// 对齐 CasingOrderModel::getPrevSortNum：按 casing_order_id 取同等级上一发
async function getPrevSortNum(casingId: number, level: number, casingOrderId: number): Promise<number> {
  const [row] = await db
    .select({ sort_num: mhCasingOrder.sortNum })
    .from(mhCasingOrder)
    .leftJoin(mhCasingPrize, eq(mhCasingPrize.casingPrizeId, mhCasingOrder.casingPrizeId))
    .where(and(
      eq(mhCasingOrder.casingId, casingId),
      eq(mhCasingOrder.isUnbox, IS_UNBOX_YES),
      eq(mhCasingPrize.level, level),
      lt(mhCasingOrder.casingOrderId, casingOrderId),
    ))
    .orderBy(desc(mhCasingOrder.sortNum))
    .limit(1)
  return Number(row?.sort_num ?? 0)
}

// GET getPrizeGroupList — 对齐 CasingOrderModel::getPrizeGroupList + prizeGroupListHandle
export async function getCasingPrizeGroupList(casingId: number) {
  const rows = await db.execute(sql`
    SELECT c1.uid, c1.casing_order_id, c1.nickname, c1.goods_id, c1.sort_num, c1.create_time,
           g.name, g.cover_pic, p.level
    FROM mh_casing_order AS c1
    INNER JOIN (
      SELECT max(co.casing_order_id) AS casing_order_id
      FROM mh_casing_order AS co
      LEFT JOIN mh_casing_prize AS cp ON cp.casing_prize_id = co.casing_prize_id
      WHERE co.casing_id = ${casingId} AND co.is_unbox = ${IS_UNBOX_YES}
      GROUP BY cp.level
    ) AS c2 ON c1.casing_order_id = c2.casing_order_id
    LEFT JOIN mh_goods AS g ON g.goods_id = c1.goods_id
    LEFT JOIN mh_casing_prize AS p ON p.casing_prize_id = c1.casing_prize_id
    ORDER BY p.level DESC
  `)

  const list = (rows.rows as Array<{
    uid: number
    casing_order_id: number
    nickname: string
    goods_id: number
    sort_num: number
    create_time: Date | string | null
    name: string | null
    cover_pic: string | null
    level: number | null
  }>)

  if (!list.length) return []

  const levels = await getCasingLevels()
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))
  const domain = await getSourceDomainName()
  const lastSortNum = await getLastSortNum(casingId)
  const badgeMap = await getUserReceiveBadgePicMap(list.map(v => Number(v.uid ?? 0)), domain)

  const out = []
  for (const val of list) {
    const level = Number(val.level ?? 0)
    const casingOrderId = Number(val.casing_order_id)
    const sortNum = Number(val.sort_num ?? 0)
    const uid = Number(val.uid ?? 0)
    const prevSortNum = await getPrevSortNum(casingId, level, casingOrderId)
    const createTime = val.create_time instanceof Date
      ? val.create_time
      : (val.create_time ? new Date(val.create_time) : null)
    out.push({
      uid,
      casing_order_id: casingOrderId,
      nickname: val.nickname || '',
      goods_id: Number(val.goods_id ?? 0),
      sort_num: sortNum,
      create_time: formatHongKongTime(createTime),
      name: val.name || '',
      cover_pic: getFullPath(val.cover_pic || '', domain),
      level,
      level_name: levelMap.get(level) ?? '未知',
      badge_pic: badgeMap.get(uid) || '',
      prev_interval: Math.abs(sortNum - prevSortNum),
      last_interval: Math.abs(lastSortNum - sortNum),
    })
  }
  return out
}

// GET getPrizeList — 对齐 CasingOrderModel::getPrizeList + prizeListHandle
export async function getCasingPrizeList(params: {
  page: number
  pageSize: number
  casingId: number
  level?: number
  scale?: number
}) {
  const page = Math.max(1, params.page)
  const pageSize = Math.min(Math.max(10, params.pageSize), 50)
  const level = params.level ?? -1
  const scale = params.scale ?? 0

  const conditions = [
    eq(mhCasingOrder.casingId, params.casingId),
    eq(mhCasingOrder.isUnbox, IS_UNBOX_YES),
  ]
  if (scale > 0) conditions.push(sql`${mhCasingOrder.casingOrderId} <= ${scale}`)
  if (level >= 0) conditions.push(eq(mhCasingPrize.level, level))
  const where = and(...conditions)

  const [totalRow] = await db
    .select({ total: count() })
    .from(mhCasingOrder)
    .leftJoin(mhCasingPrize, eq(mhCasingPrize.casingPrizeId, mhCasingOrder.casingPrizeId))
    .where(where)

  const rows = await db
    .select({
      uid: mhCasingOrder.uid,
      casing_order_id: mhCasingOrder.casingOrderId,
      nickname: mhCasingOrder.nickname,
      avatar: mhCasingOrder.avatar,
      goods_id: mhCasingOrder.goodsId,
      sort_num: mhCasingOrder.sortNum,
      create_time: mhCasingOrder.createTime,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      level: mhCasingPrize.level,
      vip_level: mhUser.vipLevel,
    })
    .from(mhCasingOrder)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhCasingOrder.goodsId))
    .leftJoin(mhCasingPrize, eq(mhCasingPrize.casingPrizeId, mhCasingOrder.casingPrizeId))
    .leftJoin(mhUser, eq(mhUser.uid, mhCasingOrder.uid))
    .where(where)
    .orderBy(desc(mhCasingOrder.casingOrderId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  const levels = await getCasingLevels()
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))
  const domain = await getSourceDomainName()
  const lastSortNum = await getLastSortNum(params.casingId)
  const badgeMap = await getUserReceiveBadgePicMap(rows.map(v => Number(v.uid ?? 0)), domain)

  const list = []
  for (const val of rows) {
    const lv = Number(val.level ?? 0)
    const sortNum = Number(val.sort_num ?? 0)
    const uid = Number(val.uid ?? 0)
    const casingOrderId = Number(val.casing_order_id)
    const prevSortNum = await getPrevSortNum(params.casingId, lv, casingOrderId)
    list.push({
      uid,
      casing_order_id: casingOrderId,
      nickname: val.nickname || '',
      avatar: getFullPath(val.avatar || '', domain),
      goods_id: Number(val.goods_id ?? 0),
      sort_num: sortNum,
      create_time: formatHongKongTime(val.create_time),
      name: val.name || '',
      cover_pic: getFullPath(val.cover_pic || '', domain),
      level: lv,
      level_name: levelMap.get(lv) ?? '未知',
      vip_level: Number(val.vip_level ?? 0),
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
