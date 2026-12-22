import 'server-only'
import { and, asc, count, desc, eq, gt, lt, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoutique,
  mhGoods,
  mhStages,
  mhStagesBarrier,
  mhStagesBarrierPrize,
  mhStagesBarrierTickets,
  mhStagesOrder,
  mhUser,
  mhUserLotteryNum,
} from '@/db/schema'
import { getUserReceiveBadgePicMap } from '@/lib/client/badge'
import {
  fenToYuan,
  getFullPath,
  getSourceDomainName,
  intToPercentage,
} from '@/lib/client/format'
import { toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

function formatHongKongTime(date: Date | null): string {
  if (!date) return ''
  return toHongKongTimestamp(date).replace('T', ' ').slice(0, 19)
}

const IS_RELEASE_HIDE = 0
const STATUS_DELETE = 1
const STATUS_NORMAL = 0
const BOUTIQUE_KEY_STAGES = 'stages'
const PLAY_TYPE_BARRIER = 5 // UserLotteryNumModel::PLAY_TYPE_BARRIER

export class StagesError extends Error {
  constructor(message: string) {
    super(message)
  }
}

async function incrStagesHot(stagesId: number, baseHot: number): Promise<number> {
  const redis = getRedis()
  const key = buildRedisKey(`box:hot:stages:${stagesId}`)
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

export async function getStagesLevels() {
  const rows = await db
    .select({
      boutique_id: mhBoutique.boutiqueId,
      level_key: mhBoutique.levelKey,
      level_name: mhBoutique.levelName,
    })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, BOUTIQUE_KEY_STAGES))
    .orderBy(asc(mhBoutique.boutiqueId))

  return rows.map(r => ({
    level_key: r.level_key,
    level_name: r.level_name,
  }))
}

async function getFreeLotteryNum(uid: number, stagesId: number): Promise<number> {
  if (uid < 1) return 0
  const [row] = await db
    .select({ num: mhUserLotteryNum.num })
    .from(mhUserLotteryNum)
    .where(and(
      eq(mhUserLotteryNum.uid, uid),
      eq(mhUserLotteryNum.masterId, stagesId),
      eq(mhUserLotteryNum.playType, PLAY_TYPE_BARRIER),
    ))
    .limit(1)
  return Number(row?.num ?? 0)
}

export async function requireReleasedStages(stagesId: number) {
  const [row] = await db.select().from(mhStages).where(eq(mhStages.stagesId, stagesId)).limit(1)
  if (!row || row.isRelease === IS_RELEASE_HIDE || row.status === STATUS_DELETE) {
    throw new StagesError('闖關賞未上架')
  }
  return row
}

export async function getBarrierById(stagesBarrierId: number) {
  const [row] = await db
    .select()
    .from(mhStagesBarrier)
    .where(and(
      eq(mhStagesBarrier.stagesBarrierId, stagesBarrierId),
      eq(mhStagesBarrier.status, STATUS_NORMAL),
    ))
    .limit(1)
  return row ?? null
}

export async function getNextBarrier(stagesId: number, barrierNum: number) {
  const [row] = await db
    .select()
    .from(mhStagesBarrier)
    .where(and(
      eq(mhStagesBarrier.stagesId, stagesId),
      eq(mhStagesBarrier.status, STATUS_NORMAL),
      gt(mhStagesBarrier.barrierNum, barrierNum),
    ))
    .orderBy(asc(mhStagesBarrier.barrierNum))
    .limit(1)
  return row ?? null
}

export async function getMaxBarrierNum(stagesId: number): Promise<number> {
  const [row] = await db
    .select({ barrierNum: mhStagesBarrier.barrierNum })
    .from(mhStagesBarrier)
    .where(and(
      eq(mhStagesBarrier.stagesId, stagesId),
      eq(mhStagesBarrier.status, STATUS_NORMAL),
    ))
    .orderBy(desc(mhStagesBarrier.barrierNum))
    .limit(1)
  return Number(row?.barrierNum ?? 0)
}

// GET barrierList — 对齐 StagesController::barrierList + barrierTicketsHandle
export async function getBarrierList(stagesId: number, uid = 0, reportHot = 0) {
  const stages = await requireReleasedStages(stagesId)
  if (reportHot === 1) {
    await incrStagesHot(stagesId, Number(stages.hotValue ?? 0))
  }

  const barrierRows = await db
    .select()
    .from(mhStagesBarrier)
    .where(and(
      eq(mhStagesBarrier.stagesId, stagesId),
      eq(mhStagesBarrier.status, STATUS_NORMAL),
    ))
    .orderBy(asc(mhStagesBarrier.barrierNum))

  if (barrierRows.length === 0) {
    return { last_barrier_prize: [], barrier_list: [] }
  }

  const ticketMap = new Map<number, number>()
  if (uid > 0) {
    const tickets = await db
      .select({
        stagesBarrierId: mhStagesBarrierTickets.stagesBarrierId,
        ticket: mhStagesBarrierTickets.ticket,
      })
      .from(mhStagesBarrierTickets)
      .where(and(
        eq(mhStagesBarrierTickets.uid, uid),
        eq(mhStagesBarrierTickets.stagesId, stagesId),
      ))
    for (const t of tickets) {
      ticketMap.set(Number(t.stagesBarrierId), Number(t.ticket ?? 0))
    }
  }

  const lastBarrierId = Number(barrierRows[barrierRows.length - 1]!.stagesBarrierId)
  const domain = await getSourceDomainName()
  const topPrizes = await db
    .select({
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
    })
    .from(mhStagesBarrierPrize)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhStagesBarrierPrize.goodsId))
    .where(and(
      eq(mhStagesBarrierPrize.stagesBarrierId, lastBarrierId),
      eq(mhStagesBarrierPrize.status, STATUS_NORMAL),
    ))
    .orderBy(desc(mhGoods.price), asc(mhStagesBarrierPrize.stagesBarrierPrizeId))
    .limit(4)

  const lastBarrierPrize = topPrizes.map(p => ({
    name: p.name ?? '',
    cover_pic: getFullPath(p.cover_pic, domain),
  }))

  // 今日关主：最终关当天最新一条子单
  const todayStart = toHongKongTimestamp(new Date()).slice(0, 10) + 'T00:00:00+08:00'
  const [defender] = await db
    .select({
      nickname: mhStagesOrder.nickname,
      avatar: mhStagesOrder.avatar,
      create_time: mhStagesOrder.createTime,
    })
    .from(mhStagesOrder)
    .where(and(
      eq(mhStagesOrder.stagesId, stagesId),
      eq(mhStagesOrder.stagesBarrierId, lastBarrierId),
      sql`${mhStagesOrder.createTime} >= ${todayStart}::timestamptz`,
    ))
    .orderBy(desc(mhStagesOrder.stagesOrderId))
    .limit(1)

  const barrierList = barrierRows.map((b, key) => {
    const isLast = key === barrierRows.length - 1
    return {
      stages_barrier_id: b.stagesBarrierId,
      stages_id: b.stagesId,
      barrier_num: b.barrierNum,
      status: b.status,
      ticket: ticketMap.get(Number(b.stagesBarrierId)) ?? 0,
      defender: isLast && defender
        ? {
            nickname: defender.nickname || '',
            avatar: getFullPath(defender.avatar, domain),
            create_time: formatHongKongTime(defender.create_time),
          }
        : {},
      box_activity_reward: {}, // 活动表未迁入
    }
  })

  return { last_barrier_prize: lastBarrierPrize, barrier_list: barrierList }
}

// GET barrierDetail — 对齐 StagesController::barrierDetail
export async function getBarrierDetail(stagesBarrierId: number, uid = 0) {
  const barrier = await getBarrierById(stagesBarrierId)
  if (!barrier) throw new StagesError('關卡不存在')

  const stages = await requireReleasedStages(Number(barrier.stagesId))
  const domain = await getSourceDomainName()
  const priceFen = Number(stages.price)

  const levels = await getStagesLevels()
  const prizeRows = await db
    .select({
      stages_barrier_prize_id: mhStagesBarrierPrize.stagesBarrierPrizeId,
      stages_barrier_id: mhStagesBarrierPrize.stagesBarrierId,
      stages_id: mhStagesBarrierPrize.stagesId,
      goods_id: mhStagesBarrierPrize.goodsId,
      level: mhStagesBarrierPrize.level,
      probability: mhStagesBarrierPrize.probability,
      is_pass: mhStagesBarrierPrize.isPass,
      status: mhStagesBarrierPrize.status,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
      is_presale: mhGoods.isPresale,
    })
    .from(mhStagesBarrierPrize)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhStagesBarrierPrize.goodsId))
    .where(and(
      eq(mhStagesBarrierPrize.stagesBarrierId, stagesBarrierId),
      eq(mhStagesBarrierPrize.status, STATUS_NORMAL),
    ))
    .orderBy(desc(mhGoods.price), asc(mhStagesBarrierPrize.stagesBarrierPrizeId))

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
      stages_barrier_prize_id: prize.stages_barrier_prize_id,
      stages_barrier_id: prize.stages_barrier_id,
      stages_id: prize.stages_id,
      goods_id: prize.goods_id,
      level: prize.level,
      probability: pct,
      is_pass: prize.is_pass,
      status: prize.status,
      name: prize.name ?? '',
      cover_pic: getFullPath(prize.cover_pic, domain),
      price: fenToYuan(prize.price),
      cost_price: fenToYuan(prize.cost_price),
      recovery_price: fenToYuan(prize.recovery_price),
      goods_type: prize.goods_type,
      is_presale: prize.is_presale,
    })
  }

  // 详情页读热度：旧 BoxHotValue::get，不强制 incr
  let displayHot = Number(stages.hotValue ?? 0)
  try {
    const redis = getRedis()
    const cached = await redis.get(buildRedisKey(`box:hot:stages:${stages.stagesId}`))
    if (cached != null) displayHot = Math.max(Number(cached), displayHot)
  }
  catch {
    // Redis 不可用时回落库基值
  }

  return {
    stages: {
      stages_id: stages.stagesId,
      name: stages.name,
      cover_pic: getFullPath(stages.coverPic, domain),
      price: fenToYuan(priceFen),
      hot_value: displayHot,
      free_lottery_num: await getFreeLotteryNum(uid, Number(stages.stagesId)),
      is_wish_exhibition: false, // 心愿 FAB 本批跳过
      select_goods_total: 0,
      light_up_num: 0,
    },
    pay_price: {
      single_price: fenToYuan(priceFen),
      three_price: fenToYuan(priceFen * 3),
      five_price: fenToYuan(priceFen * 5),
      ten_price: fenToYuan(priceFen * 10),
      thirty_price: fenToYuan(priceFen * 30),
    },
    level_prize_list: Array.from(levelMap.values()),
  }
}

// GET barrierTicket
export async function getBarrierTicket(stagesBarrierId: number, uid: number) {
  const barrier = await getBarrierById(stagesBarrierId)
  if (!barrier) throw new StagesError('關卡不存在')
  await requireReleasedStages(Number(barrier.stagesId))

  let barrierTicket = 0
  let nextBarrierTicket = 0
  if (uid > 0) {
    if (Number(barrier.barrierNum) > 1) {
      const [row] = await db
        .select({ ticket: mhStagesBarrierTickets.ticket })
        .from(mhStagesBarrierTickets)
        .where(and(
          eq(mhStagesBarrierTickets.uid, uid),
          eq(mhStagesBarrierTickets.stagesId, Number(barrier.stagesId)),
          eq(mhStagesBarrierTickets.stagesBarrierId, stagesBarrierId),
        ))
        .limit(1)
      barrierTicket = Number(row?.ticket ?? 0)
    }
    const next = await getNextBarrier(Number(barrier.stagesId), Number(barrier.barrierNum))
    if (next) {
      const [row] = await db
        .select({ ticket: mhStagesBarrierTickets.ticket })
        .from(mhStagesBarrierTickets)
        .where(and(
          eq(mhStagesBarrierTickets.uid, uid),
          eq(mhStagesBarrierTickets.stagesId, Number(next.stagesId)),
          eq(mhStagesBarrierTickets.stagesBarrierId, Number(next.stagesBarrierId)),
        ))
        .limit(1)
      nextBarrierTicket = Number(row?.ticket ?? 0)
    }
  }

  return { barrier_ticket: barrierTicket, next_barrier_ticket: nextBarrierTicket }
}

async function getLastSortNum(stagesBarrierId: number): Promise<number> {
  const [row] = await db
    .select({ sort_num: mhStagesOrder.sortNum })
    .from(mhStagesOrder)
    .where(eq(mhStagesOrder.stagesBarrierId, stagesBarrierId))
    .orderBy(desc(mhStagesOrder.sortNum))
    .limit(1)
  return Number(row?.sort_num ?? 0)
}

async function getPrevSortNum(stagesBarrierId: number, level: number, stagesOrderId: number): Promise<number> {
  const [row] = await db
    .select({ sort_num: mhStagesOrder.sortNum })
    .from(mhStagesOrder)
    .leftJoin(mhStagesBarrierPrize, eq(mhStagesBarrierPrize.stagesBarrierPrizeId, mhStagesOrder.stagesBarrierPrizeId))
    .where(and(
      eq(mhStagesOrder.stagesBarrierId, stagesBarrierId),
      eq(mhStagesBarrierPrize.level, level),
      lt(mhStagesOrder.stagesOrderId, stagesOrderId),
    ))
    .orderBy(desc(mhStagesOrder.sortNum))
    .limit(1)
  return Number(row?.sort_num ?? 0)
}

// GET getPrizeGroupList
export async function getStagesPrizeGroupList(stagesBarrierId: number) {
  const rows = await db.execute(sql`
    SELECT s1.uid, s1.stages_order_id, s1.goods_id, s1.sort_num, s1.create_time,
           g.name, g.cover_pic, p.level, u.nickname, s1.nickname AS old_nickname
    FROM mh_stages_order AS s1
    INNER JOIN (
      SELECT max(so.stages_order_id) AS stages_order_id
      FROM mh_stages_order AS so
      LEFT JOIN mh_stages_barrier_prize AS sp ON sp.stages_barrier_prize_id = so.stages_barrier_prize_id
      WHERE so.stages_barrier_id = ${stagesBarrierId}
      GROUP BY sp.level
    ) AS s2 ON s1.stages_order_id = s2.stages_order_id
    LEFT JOIN mh_goods AS g ON g.goods_id = s1.goods_id
    LEFT JOIN mh_stages_barrier_prize AS p ON p.stages_barrier_prize_id = s1.stages_barrier_prize_id
    LEFT JOIN mh_user AS u ON u.uid = s1.uid
    ORDER BY p.level DESC
  `)

  const list = (rows.rows as Array<{
    uid: number
    stages_order_id: number
    goods_id: number
    sort_num: number
    create_time: Date | string | null
    name: string | null
    cover_pic: string | null
    level: number | null
    nickname: string | null
    old_nickname: string | null
  }>)

  if (!list.length) return []

  const levels = await getStagesLevels()
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))
  const domain = await getSourceDomainName()
  const lastSortNum = await getLastSortNum(stagesBarrierId)
  const badgeMap = await getUserReceiveBadgePicMap(list.map(v => Number(v.uid ?? 0)), domain)

  const out = []
  for (const val of list) {
    const level = Number(val.level ?? 0)
    const stagesOrderId = Number(val.stages_order_id)
    const sortNum = Number(val.sort_num ?? 0)
    const uid = Number(val.uid ?? 0)
    const prevSortNum = await getPrevSortNum(stagesBarrierId, level, stagesOrderId)
    const createTime = val.create_time instanceof Date
      ? val.create_time
      : (val.create_time ? new Date(val.create_time) : null)
    out.push({
      uid,
      stages_order_id: stagesOrderId,
      goods_id: Number(val.goods_id ?? 0),
      sort_num: sortNum,
      create_time: formatHongKongTime(createTime),
      name: val.name || '',
      cover_pic: getFullPath(val.cover_pic || '', domain),
      level,
      level_name: levelMap.get(level) ?? '未知',
      nickname: val.nickname || val.old_nickname || '',
      badge_pic: badgeMap.get(uid) || '',
      prev_interval: Math.abs(sortNum - prevSortNum),
      last_interval: Math.abs(lastSortNum - sortNum),
      box_activity_reward: [],
    })
  }
  return out
}

// GET getPrizeList
export async function getStagesPrizeList(params: {
  page: number
  pageSize: number
  stagesBarrierId: number
  level?: number
  scale?: number
}) {
  const page = Math.max(1, params.page)
  const pageSize = Math.min(Math.max(10, params.pageSize), 50)
  const level = params.level ?? -1
  const scale = params.scale ?? 0

  const conditions = [eq(mhStagesOrder.stagesBarrierId, params.stagesBarrierId)]
  if (scale > 0) conditions.push(sql`${mhStagesOrder.stagesOrderId} <= ${scale}`)
  if (level >= 0) conditions.push(eq(mhStagesBarrierPrize.level, level))
  const where = and(...conditions)

  const [totalRow] = await db
    .select({ total: count() })
    .from(mhStagesOrder)
    .leftJoin(mhStagesBarrierPrize, eq(mhStagesBarrierPrize.stagesBarrierPrizeId, mhStagesOrder.stagesBarrierPrizeId))
    .where(where)

  const rows = await db
    .select({
      uid: mhStagesOrder.uid,
      stages_order_id: mhStagesOrder.stagesOrderId,
      order_id: mhStagesOrder.orderId,
      goods_id: mhStagesOrder.goodsId,
      sort_num: mhStagesOrder.sortNum,
      create_time: mhStagesOrder.createTime,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      level: mhStagesBarrierPrize.level,
      nickname: mhUser.nickname,
      old_nickname: mhStagesOrder.nickname,
      avatar: mhUser.avatar,
      vip_level: mhUser.vipLevel,
    })
    .from(mhStagesOrder)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhStagesOrder.goodsId))
    .leftJoin(mhStagesBarrierPrize, eq(mhStagesBarrierPrize.stagesBarrierPrizeId, mhStagesOrder.stagesBarrierPrizeId))
    .leftJoin(mhUser, eq(mhUser.uid, mhStagesOrder.uid))
    .where(where)
    .orderBy(desc(mhStagesOrder.stagesOrderId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  const levels = await getStagesLevels()
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))
  const domain = await getSourceDomainName()
  const lastSortNum = await getLastSortNum(params.stagesBarrierId)
  const badgeMap = await getUserReceiveBadgePicMap(rows.map(v => Number(v.uid ?? 0)), domain)

  const list = []
  for (const val of rows) {
    const lv = Number(val.level ?? 0)
    const sortNum = Number(val.sort_num ?? 0)
    const uid = Number(val.uid ?? 0)
    const stagesOrderId = Number(val.stages_order_id)
    const prevSortNum = await getPrevSortNum(params.stagesBarrierId, lv, stagesOrderId)
    list.push({
      uid,
      stages_order_id: stagesOrderId,
      order_id: Number(val.order_id ?? 0),
      goods_id: Number(val.goods_id ?? 0),
      sort_num: sortNum,
      create_time: formatHongKongTime(val.create_time),
      name: val.name || '',
      cover_pic: getFullPath(val.cover_pic || '', domain),
      level: lv,
      level_name: levelMap.get(lv) ?? '未知',
      nickname: val.nickname || val.old_nickname || '',
      avatar: getFullPath(val.avatar || '', domain),
      vip_level: Number(val.vip_level ?? 0),
      badge_pic: badgeMap.get(uid) || '',
      prev_interval: Math.abs(sortNum - prevSortNum),
      last_interval: Math.abs(lastSortNum - sortNum),
      box_activity_reward: [],
    })
  }

  return {
    total: Number(totalRow?.total ?? 0),
    list,
  }
}
