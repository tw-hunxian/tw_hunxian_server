import 'server-only'
import { and, asc, count, desc, eq, lt, sql, sum } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoutique,
  mhGoods,
  mhKing,
  mhKingCommission,
  mhKingOrder,
  mhKingPrize,
  mhKingRecord,
  mhUser,
  mhUserLotteryNum,
} from '@/db/schema'
import { getUserReceiveBadgePicMap } from '@/lib/client/badge'
import {
  calcDiscountPriceYuan,
  ceilToFenOrYuan,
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
const BOUTIQUE_KEY_KING = 'king'
const PLAY_TYPE_KING = 8

export class KingError extends Error {
  constructor(message: string) {
    super(message)
  }
}

async function incrKingHot(kingId: number, baseHot: number): Promise<number> {
  const redis = getRedis()
  const key = buildRedisKey(`box:hot:king:${kingId}`)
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

export async function getKingLevels() {
  const rows = await db
    .select({
      boutique_id: mhBoutique.boutiqueId,
      level_key: mhBoutique.levelKey,
      level_name: mhBoutique.levelName,
    })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_KING))
    .orderBy(asc(mhBoutique.boutiqueId))

  return rows.map(r => ({
    level_key: r.level_key,
    level_name: r.level_name,
  }))
}

async function requireReleasedKing(kingId: number) {
  const [row] = await db.select().from(mhKing).where(eq(mhKing.kingId, kingId)).limit(1)
  if (!row || row.isRelease === IS_RELEASE_HIDE || row.status === STATUS_DELETE) {
    throw new KingError('魔王賞未上架')
  }
  return row
}

async function getFreeLotteryNum(uid: number, kingId: number): Promise<number> {
  if (uid < 1) return 0
  const [row] = await db
    .select({ num: mhUserLotteryNum.num })
    .from(mhUserLotteryNum)
    .where(and(
      eq(mhUserLotteryNum.uid, uid),
      eq(mhUserLotteryNum.masterId, kingId),
      eq(mhUserLotteryNum.playType, PLAY_TYPE_KING),
    ))
    .limit(1)
  return Number(row?.num ?? 0)
}

// GET detail — 对齐 KingController::detail
export async function getKingDetail(kingId: number, uid = 0) {
  const king = await requireReleasedKing(kingId)
  const domain = await getSourceDomainName()
  const hotValue = await incrKingHot(kingId, Number(king.hotValue ?? 0))

  const priceFen = Number(king.price)
  const rate = Number(king.discountsRate ?? 0)
  const disSingle = rate > 0 ? calcDiscountPriceYuan(priceFen, rate) : fenToYuan(priceFen)

  const levels = await getKingLevels()
  const prizeRows = await db
    .select({
      king_prize_id: mhKingPrize.kingPrizeId,
      goods_id: mhKingPrize.goodsId,
      level: mhKingPrize.level,
      probability: mhKingPrize.probability,
      is_king: mhKingPrize.isKing,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
      is_presale: mhGoods.isPresale,
    })
    .from(mhKingPrize)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhKingPrize.goodsId))
    .where(and(
      eq(mhKingPrize.kingId, kingId),
      eq(mhKingPrize.status, STATUS_NORMAL),
    ))
    .orderBy(desc(mhGoods.price), asc(mhKingPrize.kingPrizeId))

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
      king_prize_id: prize.king_prize_id,
      goods_id: prize.goods_id,
      level: prize.level,
      probability: pct,
      is_king: prize.is_king,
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
      king_id: king.kingId,
      name: king.name,
      cover_pic: getFullPath(king.coverPic, domain),
      big_pic: getFullPath(king.bigPic, domain),
      price: fenToYuan(priceFen),
      discounts_rate: rate,
      hot_value: hotValue,
      commission_rate: Number(king.commissionRate ?? 0),
      commission_expire: Number(king.commissionExpire ?? 0),
      free_lottery_num: await getFreeLotteryNum(uid, kingId),
    },
    pay_price: {
      single_price: fenToYuan(priceFen),
      dis_single_price: disSingle,
      three_price: fenToYuan(priceFen * 3),
      dis_three_price: Number((disSingle * 3).toFixed(2)),
      ten_price: fenToYuan(priceFen * 10),
      dis_ten_price: Number((disSingle * 10).toFixed(2)),
      thirty_price: fenToYuan(priceFen * 30),
      dis_thirty_price: Number((disSingle * 30).toFixed(2)),
    },
    level_prize_list: Array.from(levelMap.values()),
  }
}

async function getLastSortNum(kingId: number): Promise<number> {
  const [row] = await db
    .select({ sort_num: mhKingOrder.sortNum })
    .from(mhKingOrder)
    .leftJoin(mhKingPrize, eq(mhKingPrize.kingPrizeId, mhKingOrder.kingPrizeId))
    .where(eq(mhKingOrder.kingId, kingId))
    .orderBy(desc(mhKingOrder.sortNum))
    .limit(1)
  return Number(row?.sort_num ?? 0)
}

async function getPrevSortNum(kingId: number, level: number, kingOrderId: number): Promise<number> {
  const [row] = await db
    .select({ sort_num: mhKingOrder.sortNum })
    .from(mhKingOrder)
    .leftJoin(mhKingPrize, eq(mhKingPrize.kingPrizeId, mhKingOrder.kingPrizeId))
    .where(and(
      eq(mhKingOrder.kingId, kingId),
      eq(mhKingPrize.level, level),
      lt(mhKingOrder.kingOrderId, kingOrderId),
    ))
    .orderBy(desc(mhKingOrder.sortNum))
    .limit(1)
  return Number(row?.sort_num ?? 0)
}

// GET getPrizeGroupList — 对齐 KingOrderModel::getPrizeGroupList + prizeGroupListHandle
export async function getKingPrizeGroupList(kingId: number) {
  const rows = await db.execute(sql`
    SELECT b1.uid, b1.king_order_id, b1.nickname, b1.goods_id, b1.sort_num, b1.create_time,
           g.name, g.cover_pic, p.level
    FROM mh_king_order AS b1
    INNER JOIN (
      SELECT max(ko.king_order_id) AS king_order_id
      FROM mh_king_order AS ko
      LEFT JOIN mh_king_prize AS kp ON kp.king_prize_id = ko.king_prize_id
      WHERE ko.king_id = ${kingId}
      GROUP BY kp.level
    ) AS b2 ON b1.king_order_id = b2.king_order_id
    LEFT JOIN mh_goods AS g ON g.goods_id = b1.goods_id
    LEFT JOIN mh_king_prize AS p ON p.king_prize_id = b1.king_prize_id
    ORDER BY p.level DESC
  `)

  const list = (rows.rows as Array<{
    uid: number
    king_order_id: number
    nickname: string
    goods_id: number
    sort_num: number
    create_time: Date | string | null
    name: string | null
    cover_pic: string | null
    level: number | null
  }>)

  if (!list.length) return []

  const levels = await getKingLevels()
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))
  const domain = await getSourceDomainName()
  const lastSortNum = await getLastSortNum(kingId)
  const badgeMap = await getUserReceiveBadgePicMap(list.map(v => Number(v.uid ?? 0)), domain)

  const out = []
  for (const val of list) {
    const level = Number(val.level ?? 0)
    const kingOrderId = Number(val.king_order_id)
    const sortNum = Number(val.sort_num ?? 0)
    const uid = Number(val.uid ?? 0)
    const prevSortNum = await getPrevSortNum(kingId, level, kingOrderId)
    const createTime = val.create_time instanceof Date
      ? val.create_time
      : (val.create_time ? new Date(val.create_time) : null)
    out.push({
      uid,
      king_order_id: kingOrderId,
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

// GET getPrizeList — 对齐 KingOrderModel::getPrizeList + prizeListHandle
export async function getKingPrizeList(params: {
  page: number
  pageSize: number
  kingId: number
  level?: number
}) {
  const page = Math.max(1, params.page)
  const pageSize = Math.min(Math.max(10, params.pageSize), 50)
  const level = params.level ?? -1

  const conditions = [eq(mhKingOrder.kingId, params.kingId)]
  if (level >= 0) conditions.push(eq(mhKingPrize.level, level))
  const where = and(...conditions)

  const [totalRow] = await db
    .select({ total: count() })
    .from(mhKingOrder)
    .leftJoin(mhKingPrize, eq(mhKingPrize.kingPrizeId, mhKingOrder.kingPrizeId))
    .where(where)

  const rows = await db
    .select({
      uid: mhKingOrder.uid,
      king_order_id: mhKingOrder.kingOrderId,
      goods_id: mhKingOrder.goodsId,
      sort_num: mhKingOrder.sortNum,
      create_time: mhKingOrder.createTime,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      level: mhKingPrize.level,
      nickname: mhKingOrder.nickname,
      avatar: mhKingOrder.avatar,
      vip_level: mhUser.vipLevel,
    })
    .from(mhKingOrder)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhKingOrder.goodsId))
    .leftJoin(mhKingPrize, eq(mhKingPrize.kingPrizeId, mhKingOrder.kingPrizeId))
    .leftJoin(mhUser, eq(mhUser.uid, mhKingOrder.uid))
    .where(where)
    .orderBy(desc(mhKingOrder.kingOrderId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  const levels = await getKingLevels()
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))
  const domain = await getSourceDomainName()
  const lastSortNum = await getLastSortNum(params.kingId)
  const badgeMap = await getUserReceiveBadgePicMap(rows.map(v => Number(v.uid ?? 0)), domain)

  const list = []
  for (const val of rows) {
    const lv = Number(val.level ?? 0)
    const kingOrderId = Number(val.king_order_id)
    const sortNum = Number(val.sort_num ?? 0)
    const uid = Number(val.uid ?? 0)
    const prevSortNum = await getPrevSortNum(params.kingId, lv, kingOrderId)
    list.push({
      uid,
      king_order_id: kingOrderId,
      goods_id: Number(val.goods_id ?? 0),
      sort_num: sortNum,
      create_time: formatHongKongTime(val.create_time),
      name: val.name || '',
      cover_pic: getFullPath(val.cover_pic || '', domain),
      level: lv,
      level_name: levelMap.get(lv) ?? '未知',
      nickname: val.nickname || '',
      avatar: getFullPath(val.avatar || '', domain),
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

// GET ranking — 对齐 KingService::rankingHandle
export async function getKingRanking(params: {
  page: number
  pageSize: number
  kingId: number
  uid?: number
}) {
  const page = Math.max(1, params.page)
  const pageSize = Math.min(Math.max(10, params.pageSize), 50)
  const domain = await getSourceDomainName()

  const [kingRecord] = await db
    .select()
    .from(mhKingRecord)
    .where(eq(mhKingRecord.kingId, params.kingId))
    .orderBy(desc(mhKingRecord.kingRecordId))
    .limit(1)

  let bigKing: Record<string, unknown> = {}
  if (kingRecord) {
    const [user] = await db
      .select({ nickname: mhUser.nickname, avatar: mhUser.avatar })
      .from(mhUser)
      .where(eq(mhUser.uid, kingRecord.uid))
      .limit(1)
    const [commissionData] = await db
      .select({
        total_num: sum(mhKingCommission.num),
        total_integral: sum(mhKingCommission.integral),
      })
      .from(mhKingCommission)
      .where(eq(mhKingCommission.kingRecordId, kingRecord.kingRecordId))
    const totalIntegralFen = Number(commissionData?.total_integral ?? 0)
    bigKing = {
      uid: kingRecord.uid,
      nickname: user?.nickname ?? '',
      avatar: getFullPath(user?.avatar || '', domain),
      sort_num: kingRecord.sortNum,
      total_num: Number(commissionData?.total_num ?? 0),
      total_integral: totalIntegralFen ? ceilToFenOrYuan(totalIntegralFen, true) : 0,
    }
  }

  let myRanking: Record<string, unknown> = {}
  if (params.uid && params.uid > 0) {
    const [myStats] = await db
      .select({
        receive_uid: mhKingCommission.receiveUid,
        total_num: sum(mhKingCommission.num),
        total_integral: sum(mhKingCommission.integral),
      })
      .from(mhKingCommission)
      .where(and(
        eq(mhKingCommission.receiveUid, params.uid),
        eq(mhKingCommission.kingId, params.kingId),
      ))
      .groupBy(mhKingCommission.receiveUid)

    const [myUser] = await db
      .select({ nickname: mhUser.nickname, avatar: mhUser.avatar })
      .from(mhUser)
      .where(eq(mhUser.uid, params.uid))
      .limit(1)

    if (!myStats || myStats.total_integral == null) {
      myRanking = {
        uid: params.uid,
        king_id: params.kingId,
        total_num: 0,
        total_integral: 0,
        ranking: 0,
        nickname: myUser?.nickname ?? '',
        avatar: getFullPath(myUser?.avatar || '', domain),
      }
    } else {
      const myNum = Number(myStats.total_num ?? 0)
      const higher = await db
        .select({ receive_uid: mhKingCommission.receiveUid })
        .from(mhKingCommission)
        .where(eq(mhKingCommission.kingId, params.kingId))
        .groupBy(mhKingCommission.receiveUid)
        .having(sql`sum(${mhKingCommission.num}) > ${myNum}`)
      myRanking = {
        uid: params.uid,
        king_id: params.kingId,
        total_num: myNum,
        total_integral: fenToYuan(Number(myStats.total_integral ?? 0)),
        ranking: higher.length + 1,
        nickname: myUser?.nickname ?? '',
        avatar: getFullPath(myUser?.avatar || '', domain),
      }
    }
  }

  // 对齐 KingCommissionModel::getRankingList：按 receive_uid 聚合后按抽数排序
  const allRankRows = await db
    .select({
      king_id: mhKing.kingId,
      name: mhKing.name,
      cover_pic: mhKing.coverPic,
      integral: sum(mhKingCommission.integral),
      num: sum(mhKingCommission.num),
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
    })
    .from(mhKingCommission)
    .leftJoin(mhKing, eq(mhKing.kingId, mhKingCommission.kingId))
    .leftJoin(mhUser, eq(mhUser.uid, mhKingCommission.receiveUid))
    .where(eq(mhKingCommission.kingId, params.kingId))
    .groupBy(
      mhKingCommission.receiveUid,
      mhKing.kingId,
      mhKing.name,
      mhKing.coverPic,
      mhUser.nickname,
      mhUser.avatar,
    )
    .orderBy(desc(sql`sum(${mhKingCommission.num})`))

  const total = allRankRows.length
  const listRows = allRankRows.slice((page - 1) * pageSize, page * pageSize)

  let node = (page - 1) * pageSize + 1
  const list = listRows.map((item) => ({
    king_id: Number(item.king_id ?? 0),
    name: item.name || '',
    cover_pic: getFullPath(item.cover_pic || '', domain),
    integral: ceilToFenOrYuan(Number(item.integral ?? 0), true),
    num: Number(item.num ?? 0),
    nickname: item.nickname || '',
    avatar: getFullPath(item.avatar || '', domain),
    ranking: node++,
  }))

  return {
    page,
    page_size: pageSize,
    total,
    list,
    my_ranking: myRanking,
    big_king: bigKing,
  }
}
