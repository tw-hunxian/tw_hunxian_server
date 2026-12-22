import { and, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhCoupon, mhGoods, mhRanking } from '@/db/schema'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import {
  dbTimestampGte,
  dbTimestampLte,
  getHongKongNow,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'

export class RankingError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RankingError'
  }
}

const REWARD_TYPE_COIN = 2
const REWARD_TYPE_GOODS = 3
const REWARD_TYPE_COUPON = 4
const IS_RELEASE_SHOW = 1
const STATUS_NORMAL = 0
const IS_OPEN_YES = 1

export type RankingItem = {
  uid: number
  finish_num: number
  max_finish_time: string
  nickname: string
  avatar: string
  ranking: number
}

export type MyRanking = {
  uid: number
  finish_num: number
  nickname: string
  avatar: string
  ranking: number
}

export type RankingListResult = {
  ranking_id: number
  title: string
  master_id: number
  reward_type: number
  reward_coin_type: number | null
  reward_value: string | number
  num: number
  start_time: string
  end_time: string
  is_open: number
  is_release: number
  status: number
  create_time: string
  reward_data: Record<string, unknown>
  ranking_list: RankingItem[]
  my_ranking: MyRanking | Record<string, never>
}

function formatHongKongTime(date: Date | null): string {
  if (!date) return ''
  return toHongKongTimestamp(date).replace('T', ' ').slice(0, 19)
}

// 对齐 RankingModel::getCurrentActivity
async function getCurrentActivity(masterId: number, now: Date) {
  const [row] = await db
    .select()
    .from(mhRanking)
    .where(
      and(
        eq(mhRanking.masterId, masterId),
        eq(mhRanking.isRelease, IS_RELEASE_SHOW),
        eq(mhRanking.status, STATUS_NORMAL),
        dbTimestampLte(mhRanking.startTime, now),
        dbTimestampGte(mhRanking.endTime, now),
      ),
    )
    .limit(1)
  return row ?? null
}

// 对齐 RankingModel::getPrevActivity（上期：已结束且已发奖）
async function getPrevActivity(masterId: number, now: Date) {
  const [row] = await db
    .select()
    .from(mhRanking)
    .where(
      and(
        eq(mhRanking.masterId, masterId),
        eq(mhRanking.isOpen, IS_OPEN_YES),
        dbTimestampLte(mhRanking.endTime, now),
      ),
    )
    .orderBy(desc(mhRanking.endTime))
    .limit(1)
  return row ?? null
}

// 对齐 StagesFinishRecordModel::getActivityRankingList
async function getActivityRankingList(
  pageSize: number,
  stagesId: number,
  startTime: Date,
  endTime: Date,
) {
  const startTs = toHongKongTimestamp(startTime)
  const endTs = toHongKongTimestamp(endTime)
  const rows = await db.execute(sql`
    SELECT sfr.uid, sfr.finish_num, sfr.max_finish_time, u.nickname, u.avatar
    FROM (
      SELECT uid, count(1)::int AS finish_num, max(create_time) AS max_finish_time
      FROM mh_stages_finish_record
      WHERE stages_id = ${stagesId}
        AND create_time >= ${startTs}::timestamptz
        AND create_time <= ${endTs}::timestamptz
      GROUP BY uid
    ) AS sfr
    LEFT JOIN mh_user AS u ON u.uid = sfr.uid
    ORDER BY finish_num DESC, max_finish_time ASC
    LIMIT ${pageSize}
  `)
  return rows.rows as Array<{
    uid: number
    finish_num: number
    max_finish_time: Date | string | null
    nickname: string | null
    avatar: string | null
  }>
}

// 对齐 StagesFinishRecordModel::getMyActivityRanking（end 用 < 与旧 SQL 一致）
async function getMyActivityRanking(
  uid: number,
  stagesId: number,
  startTime: Date,
  endTime: Date,
) {
  const startTs = toHongKongTimestamp(startTime)
  const endTs = toHongKongTimestamp(endTime)
  const rows = await db.execute(sql`
    SELECT t1.uid, t1.finish_num, u.nickname, u.avatar,
      (
        SELECT COUNT(DISTINCT CONCAT(t2.finish_num::text, '-', t2.last_finish_time::text)) + 1
        FROM (
          SELECT uid, COUNT(*)::int AS finish_num, MAX(create_time) AS last_finish_time
          FROM mh_stages_finish_record
          WHERE stages_id = ${stagesId}
            AND create_time >= ${startTs}::timestamptz
            AND create_time < ${endTs}::timestamptz
          GROUP BY uid
        ) t2
        WHERE t2.finish_num > t1.finish_num
          OR (t2.finish_num = t1.finish_num AND t2.last_finish_time < t1.last_finish_time)
      )::int AS ranking
    FROM (
      SELECT uid, COUNT(*)::int AS finish_num, MAX(create_time) AS last_finish_time
      FROM mh_stages_finish_record
      WHERE stages_id = ${stagesId}
        AND create_time >= ${startTs}::timestamptz
        AND create_time < ${endTs}::timestamptz
      GROUP BY uid
    ) t1
    LEFT JOIN mh_user u ON t1.uid = u.uid
    WHERE t1.uid = ${uid}
  `)
  const list = rows.rows as Array<{
    uid: number
    finish_num: number
    nickname: string | null
    avatar: string | null
    ranking: number
  }>
  return list[0] ?? null
}

// 对齐 RankingService::listHandle；无活动时返回空对象（前端 isEmptyObj → 不展示入口）
export async function getRankingLists(params: {
  masterId: number
  pageSize: number
  isPrev: number
  uid: number
}): Promise<RankingListResult | Record<string, never>> {
  const now = getHongKongNow()
  const ranking = params.isPrev > 0
    ? await getPrevActivity(params.masterId, now)
    : await getCurrentActivity(params.masterId, now)

  if (!ranking || !ranking.startTime || !ranking.endTime) return {}

  const domain = await getSourceDomainName()
  let rewardValue: string | number = ranking.rewardValue
  let rewardData: Record<string, unknown> = {}

  if (ranking.rewardType === REWARD_TYPE_COIN) {
    rewardValue = fenToYuan(Number(ranking.rewardValue))
  }
  else if (ranking.rewardType === REWARD_TYPE_GOODS) {
    // 旧 PHP 误写 nareward_valueme，此处按 reward_value 取商品
    const goodsId = Number(ranking.rewardValue)
    const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, goodsId)).limit(1)
    if (goods) {
      rewardData = {
        goods_id: goodsId,
        goods_type: goods.goodsType,
        name: goods.name,
        cover_pic: getFullPath(goods.coverPic, domain),
        price: goods.price,
        cost_price: fenToYuan(goods.costPrice),
        recovery_price: fenToYuan(goods.recoveryPrice),
      }
    }
  }
  else if (ranking.rewardType === REWARD_TYPE_COUPON) {
    const couponId = Number(ranking.rewardValue)
    const [coupon] = await db.select().from(mhCoupon).where(eq(mhCoupon.couponId, couponId)).limit(1)
    if (coupon) {
      rewardData = {
        name: coupon.name,
        attr_type: coupon.attrType,
        attr_value: coupon.attrValue,
        min_price: coupon.minPrice,
        expire_type: coupon.expireType,
        expire_day: coupon.expireDay,
      }
    }
  }

  const rawList = await getActivityRankingList(
    params.pageSize,
    ranking.masterId,
    ranking.startTime,
    ranking.endTime,
  )
  let rank = 1
  const rankingList: RankingItem[] = rawList.map((item) => ({
    uid: Number(item.uid),
    finish_num: Number(item.finish_num),
    max_finish_time: formatHongKongTime(
      item.max_finish_time instanceof Date
        ? item.max_finish_time
        : item.max_finish_time
          ? new Date(item.max_finish_time)
          : null,
    ),
    nickname: item.nickname ?? '',
    avatar: getFullPath(item.avatar, domain),
    ranking: rank++,
  }))

  let myRanking: MyRanking | Record<string, never> = {}
  if (params.uid > 0) {
    const mine = await getMyActivityRanking(
      params.uid,
      ranking.masterId,
      ranking.startTime,
      ranking.endTime,
    )
    if (mine) {
      myRanking = {
        uid: Number(mine.uid),
        finish_num: Number(mine.finish_num),
        nickname: mine.nickname ?? '',
        avatar: getFullPath(mine.avatar, domain),
        ranking: Number(mine.ranking),
      }
    }
  }

  return {
    ranking_id: ranking.rankingId,
    title: ranking.title,
    master_id: ranking.masterId,
    reward_type: ranking.rewardType,
    reward_coin_type: ranking.rewardCoinType ?? null,
    reward_value: rewardValue,
    num: Number(ranking.num ?? 1),
    start_time: formatHongKongTime(ranking.startTime),
    end_time: formatHongKongTime(ranking.endTime),
    is_open: Number(ranking.isOpen ?? 0),
    is_release: Number(ranking.isRelease ?? 0),
    status: Number(ranking.status ?? 0),
    create_time: formatHongKongTime(ranking.createTime),
    reward_data: rewardData,
    ranking_list: rankingList,
    my_ranking: myRanking,
  }
}
