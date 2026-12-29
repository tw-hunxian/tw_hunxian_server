import { and, asc, count, desc, eq, gt, inArray, like, lte, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhCoupon, mhSeason, mhSeasonReward, mhSeasonRewardReceiveRecord, mhUser } from '@/db/schema'
import { getHongKongNow, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

const STATUS_NORMAL = 0

export type SeasonListParams = {
  page: number
  limit: number
  title?: string
  state?: number // 1未结束 2已结束；0 不过滤
  isNormal?: number // >=0 按 status 过滤；默认 -1 不过滤
}

// 对齐 SeasonService::listHandle：status 覆写为 0未开始/1进行中/2已结束，保留 is_normal
function listHandle(list: Array<Record<string, unknown>>) {
  const nowDate = formatTs(getHongKongNow())
  return list.map((val) => {
    const start = String(val.start_time ?? '')
    const end = String(val.end_time ?? '')
    if (start < nowDate && end > nowDate) {
      return { ...val, state_desc: '进行中', status: 1 }
    }
    if (start > nowDate) {
      return { ...val, state_desc: '未开始', status: 0 }
    }
    if (end < nowDate) {
      return { ...val, state_desc: '已结束', status: 2 }
    }
    return { ...val, state_desc: '未知', status: -1 }
  })
}

// 对齐 SeasonModel::getList + SeasonService::listHandle
export async function getSeasonLists(params: SeasonListParams) {
  const page = params.page
  const limit = params.limit
  const title = (params.title ?? '').trim()
  const state = params.state ?? 0
  const isNormal = params.isNormal ?? -1

  const whereParts: SQL[] = []
  if (title) whereParts.push(like(mhSeason.title, `%${title}%`))

  const nowTs = toHongKongTimestamp(getHongKongNow())
  if (state === 1) {
    whereParts.push(gt(mhSeason.endTime, sql`${nowTs}::timestamptz`))
  } else if (state === 2) {
    whereParts.push(lte(mhSeason.endTime, sql`${nowTs}::timestamptz`))
  }
  if (isNormal >= 0) whereParts.push(eq(mhSeason.status, isNormal))

  const whereClause = whereParts.length > 0 ? and(...whereParts) : undefined

  const [countRow] = await db.select({ total: count() }).from(mhSeason).where(whereClause)
  const rows = await db
    .select({
      title: mhSeason.title,
      seasonId: mhSeason.seasonId,
      startTime: mhSeason.startTime,
      endTime: mhSeason.endTime,
      isNormal: mhSeason.status,
    })
    .from(mhSeason)
    .where(whereClause)
    .orderBy(asc(mhSeason.startTime))
    .offset((page - 1) * limit)
    .limit(limit)

  const mapped = rows.map((r) => ({
    title: r.title,
    season_id: r.seasonId,
    start_time: r.startTime ? formatTs(r.startTime) : '',
    end_time: r.endTime ? formatTs(r.endTime) : '',
    is_normal: r.isNormal,
  }))

  return {
    total: Number(countRow?.total ?? 0),
    page,
    limit,
    list: listHandle(mapped),
  }
}

type CouponDatum = { coupon_id: number, num: number }

// 对齐 SeasonService::detailHandle
export async function getSeasonDetail(seasonId: number) {
  const [model] = await db.select().from(mhSeason).where(eq(mhSeason.seasonId, seasonId)).limit(1)
  if (!model) return null

  const rewards = await db
    .select()
    .from(mhSeasonReward)
    .where(and(eq(mhSeasonReward.seasonId, seasonId), eq(mhSeasonReward.status, STATUS_NORMAL)))
    .orderBy(asc(mhSeasonReward.minPrice))

  const rewardList = []
  for (const reward of rewards) {
    let couponData: Array<Record<string, unknown>> = []
    if (reward.couponData) {
      let parsed: CouponDatum[] = []
      try {
        parsed = JSON.parse(reward.couponData) as CouponDatum[]
      } catch {
        parsed = []
      }
      const couponIds = parsed.map((c) => Number(c.coupon_id)).filter((id) => id > 0)
      const couponIdKey = new Map(parsed.map((c) => [Number(c.coupon_id), c]))
      if (couponIds.length > 0) {
        const couponList = await db
          .select({
            couponId: mhCoupon.couponId,
            name: mhCoupon.name,
            attrType: mhCoupon.attrType,
            attrValue: mhCoupon.attrValue,
            minPrice: mhCoupon.minPrice,
          })
          .from(mhCoupon)
          .where(inArray(mhCoupon.couponId, couponIds))

        couponData = couponList.map((val) => ({
          coupon_id: val.couponId,
          name: val.name,
          attr_type: val.attrType,
          attr_value: val.attrValue,
          min_price: val.minPrice,
          num: Number(couponIdKey.get(val.couponId)?.num ?? 0),
        }))
      }
    }

    rewardList.push({
      season_reward_id: reward.seasonRewardId,
      season_id: reward.seasonId,
      min_price: reward.minPrice,
      integral: reward.integral,
      box_coin: reward.boxCoin,
      coupon_data: couponData,
      status: reward.status,
      create_time: reward.createTime ? formatTs(reward.createTime) : null,
      update_time: reward.updateTime ? formatTs(reward.updateTime) : null,
    })
  }

  return {
    season_id: model.seasonId,
    title: model.title,
    start_time: model.startTime ? formatTs(model.startTime) : null,
    end_time: model.endTime ? formatTs(model.endTime) : null,
    status: model.status,
    create_time: model.createTime ? formatTs(model.createTime) : null,
    update_time: model.updateTime ? formatTs(model.updateTime) : null,
    reward_list: rewardList,
  }
}

export type SeasonRewardReceiveListParams = {
  seasonId: number
  page: number
  limit: number
  uid?: number
  code?: string
  phone?: string
  nickname?: string
}

// 对齐 SeasonRewardReceiveRecordModel::getList + coupon_name 展开
export async function getSeasonRewardReceiveList(params: SeasonRewardReceiveListParams) {
  const page = params.page
  const limit = params.limit
  const whereParts: SQL[] = [eq(mhSeasonRewardReceiveRecord.seasonId, params.seasonId)]
  if (params.uid) whereParts.push(eq(mhUser.uid, params.uid))
  const nickname = (params.nickname ?? '').trim()
  if (nickname) whereParts.push(like(mhUser.nickname, `%${nickname}%`))
  const phone = (params.phone ?? '').trim()
  if (phone) whereParts.push(eq(mhUser.phone, phone))
  if (params.code) whereParts.push(eq(mhUser.code, params.code))
  const whereClause = and(...whereParts)!

  const [countRow] = await db
    .select({ total: count() })
    .from(mhSeasonRewardReceiveRecord)
    .leftJoin(mhSeasonReward, eq(mhSeasonRewardReceiveRecord.seasonRewardId, mhSeasonReward.seasonRewardId))
    .leftJoin(mhUser, eq(mhSeasonRewardReceiveRecord.uid, mhUser.uid))
    .where(whereClause)

  const rows = await db
    .select({
      createTime: mhSeasonRewardReceiveRecord.createTime,
      integral: mhSeasonReward.integral,
      boxCoin: mhSeasonReward.boxCoin,
      couponData: mhSeasonReward.couponData,
      uid: mhUser.uid,
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
      phone: mhUser.phone,
      code: mhUser.code,
    })
    .from(mhSeasonRewardReceiveRecord)
    .leftJoin(mhSeasonReward, eq(mhSeasonRewardReceiveRecord.seasonRewardId, mhSeasonReward.seasonRewardId))
    .leftJoin(mhUser, eq(mhSeasonRewardReceiveRecord.uid, mhUser.uid))
    .where(whereClause)
    .orderBy(desc(mhSeasonRewardReceiveRecord.createTime))
    .offset((page - 1) * limit)
    .limit(limit)

  const list = []
  for (const item of rows) {
    let couponData: Array<Record<string, unknown>> = []
    if (item.couponData) {
      try {
        couponData = JSON.parse(item.couponData) as Array<Record<string, unknown>>
      } catch {
        couponData = []
      }
      for (let i = 0; i < couponData.length; i++) {
        const cid = Number(couponData[i].coupon_id ?? 0)
        const [c] = await db
          .select({ name: mhCoupon.name })
          .from(mhCoupon)
          .where(eq(mhCoupon.couponId, cid))
          .limit(1)
        couponData[i] = { ...couponData[i], coupon_name: c?.name ?? null }
      }
    }
    list.push({
      create_time: item.createTime ? formatTs(item.createTime) : null,
      integral: item.integral ?? 0,
      box_coin: item.boxCoin ?? 0,
      coupon_data: couponData,
      uid: item.uid ?? 0,
      nickname: item.nickname ?? '',
      avatar: item.avatar ?? '',
      phone: item.phone ?? '',
      code: item.code ?? '',
    })
  }

  return {
    total: Number(countRow?.total ?? 0),
    page,
    limit,
    list,
  }
}
