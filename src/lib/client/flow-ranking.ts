import 'server-only'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhCoupon, mhFlowRanking, mhFlowRankingReward, mhGoods, mhUser } from '@/db/schema'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import {
  dbTimestampGte,
  dbTimestampLte,
  getHongKongDateString,
  getHongKongNow,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'

const STATUS_NORMAL = 0
const IS_OPEN_NO = 0
const IS_RELEASE_SHOW = 1
const TYPE_SUB = 2 // 消费（减）
const REWARD_TYPE_INTEGRAL = 2
const REWARD_TYPE_GOODS = 3
const REWARD_TYPE_COUPON = 4

// 对齐 IntegralLogModel 消费 source_id：无限/一番/DIY/闯关/箱中箱/钥匙/魔王/对对碰
const CONSUMPTION_SOURCE_IDS = [1, 2, 3, 4, 8, 17, 18, 20] as const

export type FlowRewardItem = {
  ranking_num: number
  reward_type: number
  reward_coin_type: number
  num: number
  reward_value?: string | number
  name?: string
  cover_pic?: string
  price?: number
  cost_price?: number
  recovery_price?: number
  goods_type?: number
  attr_type?: number
  attr_value?: number
  min_price?: number
  expire_type?: number
  expire_day?: number
}

export type FlowRankItem = {
  rank: number
  code: string
  nickname: string
  avatar: string
  consumption: number
  reward_list: FlowRewardItem | []
}

export type DailyConsumptionRankingResult = {
  title: string
  start_time: string
  end_time: string
  top_list: FlowRankItem[]
  self_rank: {
    rank: number
    code: string
    nickname: string
    avatar: string
    consumption: number
  }
}

function formatHongKongTime(date: Date | string | null | undefined): string {
  if (!date) return ''
  return toHongKongTimestamp(date).replace('T', ' ').slice(0, 19) // YYYY-MM-DD HH:mm:ss
}

// 对齐 FlowRankingModel::getInProgressFlowRanking
async function getInProgressFlowRanking(now: Date) {
  const [row] = await db
    .select()
    .from(mhFlowRanking)
    .where(
      and(
        dbTimestampLte(mhFlowRanking.startTime, now),
        dbTimestampGte(mhFlowRanking.endTime, now),
        eq(mhFlowRanking.isOpen, IS_OPEN_NO),
        eq(mhFlowRanking.isRelease, IS_RELEASE_SHOW),
        eq(mhFlowRanking.status, STATUS_NORMAL),
      ),
    )
    .limit(1)
  return row ?? null
}

// 对齐 UserService::getFlowRankingRewardHandle（按 ranking_num 索引）
async function getFlowRankingRewardHandle(
  flowRankingId: number,
  domain: string,
): Promise<Record<number, FlowRewardItem>> {
  const rewardRows = await db
    .select({
      flowRankingRewardId: mhFlowRankingReward.flowRankingRewardId,
      rankingNum: mhFlowRankingReward.rankingNum,
      rewardType: mhFlowRankingReward.rewardType,
      rewardCoinType: mhFlowRankingReward.rewardCoinType,
      rewardValue: mhFlowRankingReward.rewardValue,
      num: mhFlowRankingReward.num,
    })
    .from(mhFlowRankingReward)
    .where(
      and(
        eq(mhFlowRankingReward.flowRankingId, flowRankingId),
        eq(mhFlowRankingReward.status, STATUS_NORMAL),
      ),
    )
    .orderBy(asc(mhFlowRankingReward.rankingNum))

  const list: Record<number, FlowRewardItem> = {}
  for (const val of rewardRows) {
    const data: FlowRewardItem = {
      ranking_num: val.rankingNum,
      reward_type: val.rewardType,
      reward_coin_type: val.rewardCoinType,
      num: val.num,
    }
    if (val.rewardType === REWARD_TYPE_INTEGRAL) {
      data.reward_value = fenToYuan(Number(val.rewardValue))
    }
    else if (val.rewardType === REWARD_TYPE_GOODS) {
      const goodsId = Number(val.rewardValue)
      const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, goodsId)).limit(1)
      if (goods) {
        // 对齐旧 PHP：商品价未 fenToYuan，原样返回库内分
        data.name = goods.name
        data.cover_pic = getFullPath(goods.coverPic, domain)
        data.price = goods.price
        data.cost_price = goods.costPrice
        data.recovery_price = goods.recoveryPrice
        data.goods_type = goods.goodsType
      }
    }
    else if (val.rewardType === REWARD_TYPE_COUPON) {
      const couponId = Number(val.rewardValue)
      const [coupon] = await db.select().from(mhCoupon).where(eq(mhCoupon.couponId, couponId)).limit(1)
      if (coupon) {
        data.name = coupon.name
        data.attr_type = coupon.attrType
        data.attr_value = coupon.attrValue
        data.min_price = coupon.minPrice
        data.expire_type = coupon.expireType
        data.expire_day = coupon.expireDay
      }
    }
    list[val.rankingNum] = data
  }
  return list
}

// 对齐 IntegralLogModel::getDailyConsumptionRanking
async function queryTopConsumption(startTs: string, endTs: string, limit: number) {
  const sourceList = sql.join(CONSUMPTION_SOURCE_IDS.map(id => sql`${id}`), sql`, `)
  const rows = await db.execute(sql`
    SELECT uid, SUM(num)::bigint AS total_consumption, max(create_time) AS max_finish_time
    FROM mh_integral_log
    WHERE create_time >= ${startTs}::timestamptz
      AND create_time <= ${endTs}::timestamptz
      AND type = ${TYPE_SUB}
      AND source_id IN (${sourceList})
    GROUP BY uid
    ORDER BY total_consumption DESC, max_finish_time ASC
    LIMIT ${limit}
  `)
  return rows.rows as Array<{ uid: number, total_consumption: number | string, max_finish_time: Date | string | null }>
}

// 对齐 IntegralLogModel::getUserDailyConsumption
async function queryUserConsumption(uid: number, startTs: string, endTs: string): Promise<number> {
  const sourceList = sql.join(CONSUMPTION_SOURCE_IDS.map(id => sql`${id}`), sql`, `)
  const rows = await db.execute(sql`
    SELECT COALESCE(SUM(num), 0)::bigint AS total_consumption
    FROM mh_integral_log
    WHERE uid = ${uid}
      AND create_time >= ${startTs}::timestamptz
      AND create_time <= ${endTs}::timestamptz
      AND type = ${TYPE_SUB}
      AND source_id IN (${sourceList})
  `)
  const row = rows.rows[0] as { total_consumption: number | string } | undefined
  return Number(row?.total_consumption ?? 0)
}

// 对齐 IntegralLogModel::getUserConsumptionRank（仅按消费额 DESC，无次级排序）
async function queryUserRank(uid: number, startTs: string, endTs: string): Promise<number> {
  const sourceList = sql.join(CONSUMPTION_SOURCE_IDS.map(id => sql`${id}`), sql`, `)
  const rows = await db.execute(sql`
    SELECT uid, SUM(num)::bigint AS total_consumption
    FROM mh_integral_log
    WHERE create_time >= ${startTs}::timestamptz
      AND create_time <= ${endTs}::timestamptz
      AND type = ${TYPE_SUB}
      AND source_id IN (${sourceList})
    GROUP BY uid
    ORDER BY total_consumption DESC
  `)
  const list = rows.rows as Array<{ uid: number, total_consumption: number | string }>
  for (let i = 0; i < list.length; i++) {
    if (Number(list[i].uid) === uid) return i + 1
  }
  return 0
}

// 对齐 UserController::dailyConsumptionRanking
export async function getDailyConsumptionRanking(uid: number): Promise<DailyConsumptionRankingResult> {
  const now = getHongKongNow()
  const domain = await getSourceDomainName()
  const flowRanking = await getInProgressFlowRanking(now)

  let title = ''
  let startTime: string
  let endTime: string
  let rewardList: Record<number, FlowRewardItem> = {}

  let startTs: string
  let endTs: string
  if (!flowRanking || !flowRanking.startTime || !flowRanking.endTime) {
    const day = getHongKongDateString(now)
    startTime = `${day} 00:00:00`
    endTime = `${day} 23:59:59`
    startTs = `${day}T00:00:00+08:00`
    endTs = `${day}T23:59:59+08:00`
  }
  else {
    title = flowRanking.title
    startTime = formatHongKongTime(flowRanking.startTime)
    endTime = formatHongKongTime(flowRanking.endTime)
    startTs = toHongKongTimestamp(flowRanking.startTime)
    endTs = toHongKongTimestamp(flowRanking.endTime)
    rewardList = await getFlowRankingRewardHandle(flowRanking.flowRankingId, domain)
  }

  const topRankings = await queryTopConsumption(startTs, endTs, 10)
  const topUserIds = topRankings.map(r => Number(r.uid)).filter(id => id > 0)

  const userInfos = new Map<number, { code: string, nickname: string, avatar: string }>()
  if (topUserIds.length > 0) {
    const users = await db
      .select({
        uid: mhUser.uid,
        code: mhUser.code,
        nickname: mhUser.nickname,
        avatar: mhUser.avatar,
      })
      .from(mhUser)
      .where(inArray(mhUser.uid, topUserIds))
    for (const u of users) {
      userInfos.set(u.uid, { code: u.code, nickname: u.nickname, avatar: u.avatar })
    }
  }

  const topList: FlowRankItem[] = []
  topRankings.forEach((ranking, index) => {
    const info = userInfos.get(Number(ranking.uid))
    if (!info) return
    const rank = index + 1
    topList.push({
      rank,
      code: info.code,
      nickname: info.nickname,
      avatar: getFullPath(info.avatar, domain),
      consumption: fenToYuan(Number(ranking.total_consumption)),
      reward_list: rewardList[rank] ?? [],
    })
  })

  const selfConsumptionAmount = await queryUserConsumption(uid, startTs, endTs)
  let selfRank = 0
  if (selfConsumptionAmount > 0) {
    selfRank = await queryUserRank(uid, startTs, endTs)
  }

  const [selfUser] = await db
    .select({
      code: mhUser.code,
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
    })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)

  return {
    title,
    start_time: startTime,
    end_time: endTime,
    top_list: topList,
    self_rank: {
      rank: selfRank,
      code: selfUser?.code ?? '',
      nickname: selfUser?.nickname ?? '',
      avatar: getFullPath(selfUser?.avatar ?? '', domain),
      consumption: fenToYuan(selfConsumptionAmount),
    },
  }
}
