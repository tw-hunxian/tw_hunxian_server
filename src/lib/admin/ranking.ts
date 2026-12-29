import { and, asc, count, desc, eq, like, ne, or, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhGoods,
  mhRanking,
  mhRankingRewardRecord,
  mhStages,
  mhUser,
} from '@/db/schema'
import { getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'
import { getHongKongNow, parseHongKongDatetimeLocal, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const IS_RELEASE_HIDE = 0
const IS_RELEASE_SHOW = 1
const IS_OPEN_YES = 1
const REWARD_TYPE_INTEGRAL = 2
const REWARD_TYPE_GOODS = 3
const REWARD_TYPE_COUPON = 4
const REWARD_COIN_TYPE_INTEGRAL = 1
const REWARD_COIN_TYPE_BOX_COIN = 3

export class RankingAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RankingAdminError'
  }
}

export type RankingListParams = {
  page: number
  limit: number
  title?: string
  name?: string
  isRelease?: number | null
  status?: number | null
}

export type RankingWriteInput = {
  title: string
  master_id: number
  reward_type: number
  reward_coin_type?: number
  reward_value: number | string
  num?: number
  start_time: string
  end_time: string
  is_release: number
  ranking_id?: number
}

function parseRequiredDatetime(raw: string): Date {
  const d = parseHongKongDatetimeLocal(raw)
  if (!d) throw new RankingAdminError('start_time 格式错误')
  return d
}

// 对齐 RankingModel::getList 时间重叠三路 orWhere
function timeOverlapSql(startTime: Date, endTime: Date) {
  const startTs = toHongKongTimestamp(startTime)
  const endTs = toHongKongTimestamp(endTime)
  return or(
    and(
      sql`${mhRanking.startTime} <= ${startTs}::timestamptz`,
      sql`${mhRanking.endTime} >= ${endTs}::timestamptz`,
    ),
    and(
      sql`${mhRanking.startTime} >= ${startTs}::timestamptz`,
      sql`${mhRanking.startTime} < ${endTs}::timestamptz`,
    ),
    and(
      sql`${mhRanking.endTime} > ${startTs}::timestamptz`,
      sql`${mhRanking.endTime} <= ${endTs}::timestamptz`,
    ),
  )!
}

function rewardValueToStore(rewardType: number, rewardValue: number | string): string {
  // 货币入库分；商品/券存 id 字串
  if (rewardType === REWARD_TYPE_INTEGRAL) return String(yuanToFen(rewardValue))
  return String(rewardValue)
}

// 对齐 RankingModel::getList
export async function getRankingList(params: RankingListParams) {
  const page = params.page > 0 ? params.page : 1
  const limit = params.limit > 0 ? params.limit : 20
  const title = (params.title ?? '').trim()
  const name = (params.name ?? '').trim()

  const whereParts: SQL[] = []
  if (title) whereParts.push(like(mhRanking.title, `%${title}%`))
  if (name) whereParts.push(like(mhStages.name, `%${name}%`))
  if (params.isRelease != null && [0, 1].includes(params.isRelease)) {
    whereParts.push(eq(mhRanking.isRelease, params.isRelease))
  }
  if (params.status != null && [0, 1].includes(params.status)) {
    whereParts.push(eq(mhRanking.status, params.status))
  }
  const where = whereParts.length > 0 ? and(...whereParts) : undefined

  const [totalRow] = await db
    .select({ total: count() })
    .from(mhRanking)
    .leftJoin(mhStages, eq(mhRanking.masterId, mhStages.stagesId))
    .where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      rankingId: mhRanking.rankingId,
      title: mhRanking.title,
      masterId: mhRanking.masterId,
      rewardType: mhRanking.rewardType,
      rewardCoinType: mhRanking.rewardCoinType,
      rewardValue: mhRanking.rewardValue,
      num: mhRanking.num,
      startTime: mhRanking.startTime,
      endTime: mhRanking.endTime,
      isOpen: mhRanking.isOpen,
      isRelease: mhRanking.isRelease,
      status: mhRanking.status,
      createTime: mhRanking.createTime,
    })
    .from(mhRanking)
    .leftJoin(mhStages, eq(mhRanking.masterId, mhStages.stagesId))
    .where(where)
    .orderBy(desc(mhRanking.rankingId))
    .offset((page - 1) * limit)
    .limit(limit)

  const list = rows.map((r) => ({
    ranking_id: r.rankingId,
    title: r.title,
    master_id: r.masterId,
    reward_type: r.rewardType,
    reward_coin_type: r.rewardCoinType,
    reward_value: r.rewardValue,
    num: r.num,
    start_time: r.startTime ? formatTs(r.startTime) : '',
    end_time: r.endTime ? formatTs(r.endTime) : '',
    is_open: r.isOpen,
    is_release: r.isRelease,
    status: r.status,
    create_time: r.createTime ? formatTs(r.createTime) : '',
  }))

  return { total, page, limit, list }
}

// 对齐 RankingService::getRankingDetail
export async function getRankingDetail(rankingId: number) {
  const [model] = await db.select().from(mhRanking).where(eq(mhRanking.rankingId, rankingId)).limit(1)
  if (!model) throw new RankingAdminError('數據不存在')

  const rewardData: Record<string, unknown> = {}
  const rewardValueNum = Number(model.rewardValue)
  if (model.rewardType === REWARD_TYPE_GOODS) {
    const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, rewardValueNum)).limit(1)
    if (goods) {
      const domain = await getSourceDomainName()
      rewardData.name = goods.name
      rewardData.cover_pic = getFullPath(goods.coverPic, domain)
      rewardData.price = goods.price
      rewardData.cost_price = goods.costPrice
      rewardData.recovery_price = goods.recoveryPrice
      rewardData.goods_type = goods.goodsType
    }
  } else if (model.rewardType === REWARD_TYPE_COUPON) {
    const [coupon] = await db.select().from(mhCoupon).where(eq(mhCoupon.couponId, rewardValueNum)).limit(1)
    if (coupon) {
      rewardData.name = coupon.name
      rewardData.attr_type = coupon.attrType
      rewardData.attr_value = coupon.attrValue
      rewardData.min_price = coupon.minPrice
      rewardData.expire_type = coupon.expireType
      rewardData.expire_day = coupon.expireDay
    }
  }

  const [stages] = await db
    .select({ name: mhStages.name })
    .from(mhStages)
    .where(eq(mhStages.stagesId, model.masterId))
    .limit(1)

  return {
    ranking_id: model.rankingId,
    title: model.title,
    master_id: model.masterId,
    reward_type: model.rewardType,
    reward_coin_type: model.rewardCoinType,
    reward_value: model.rewardValue,
    num: model.num,
    start_time: model.startTime ? formatTs(model.startTime) : '',
    end_time: model.endTime ? formatTs(model.endTime) : '',
    is_open: model.isOpen,
    is_release: model.isRelease,
    status: model.status,
    create_time: model.createTime ? formatTs(model.createTime) : '',
    update_time: model.updateTime ? formatTs(model.updateTime) : null,
    name: stages?.name ?? '',
    reward_data: rewardData,
  }
}

// 对齐 RankingController::addRanking
export async function addRanking(input: RankingWriteInput): Promise<void> {
  const rewardType = input.reward_type
  const rewardCoinType = input.reward_coin_type
  // 旧：in_array($rewardType, [INTEGRAL]) && !in_array($rewardCoinType, [1,3])
  if (
    rewardType === REWARD_TYPE_INTEGRAL
    && (rewardCoinType == null || ![REWARD_COIN_TYPE_INTEGRAL, REWARD_COIN_TYPE_BOX_COIN].includes(Number(rewardCoinType)))
  ) {
    throw new RankingAdminError('參數錯誤')
  }

  const startTime = parseRequiredDatetime(input.start_time)
  const endTime = parseRequiredDatetime(input.end_time)

  const [overlap] = await db
    .select({ rankingId: mhRanking.rankingId })
    .from(mhRanking)
    .where(and(
      eq(mhRanking.masterId, input.master_id),
      eq(mhRanking.status, STATUS_NORMAL),
      timeOverlapSql(startTime, endTime),
    ))
    .limit(1)
  if (overlap) throw new RankingAdminError('時間範圍重疊')

  const now = getHongKongNow()
  await db.insert(mhRanking).values({
    title: input.title,
    masterId: input.master_id,
    rewardType,
    rewardCoinType: rewardCoinType ?? 1,
    rewardValue: rewardValueToStore(rewardType, input.reward_value),
    num: input.num ?? 1,
    startTime,
    endTime,
    isRelease: input.is_release,
    createTime: now,
  })
}

// 对齐 RankingController::editRanking
export async function editRanking(input: RankingWriteInput): Promise<void> {
  const rankingId = Number(input.ranking_id)
  const rewardType = input.reward_type
  const rewardCoinType = input.reward_coin_type
  if (
    rewardType === REWARD_TYPE_INTEGRAL
    && (rewardCoinType == null || ![REWARD_COIN_TYPE_INTEGRAL, REWARD_COIN_TYPE_BOX_COIN].includes(Number(rewardCoinType)))
  ) {
    throw new RankingAdminError('參數錯誤')
  }

  const [rankingModel] = await db.select().from(mhRanking).where(eq(mhRanking.rankingId, rankingId)).limit(1)
  if (!rankingModel) throw new RankingAdminError('數據不存在')
  if (rankingModel.isRelease != IS_RELEASE_HIDE) throw new RankingAdminError('数据未下架')
  if (rankingModel.status == STATUS_DELETE) throw new RankingAdminError('該數據已被刪除')
  if (rankingModel.isOpen == IS_OPEN_YES) throw new RankingAdminError('排行榜獎勵已發放')

  const startTime = parseRequiredDatetime(input.start_time)
  const endTime = parseRequiredDatetime(input.end_time)
  const nowDate = formatTs(getHongKongNow())
  const modelStart = rankingModel.startTime ? formatTs(rankingModel.startTime) : ''
  const modelEnd = rankingModel.endTime ? formatTs(rankingModel.endTime) : ''
  // 对齐：start_time <= now && end_time >= now 不可改
  if (modelStart <= nowDate && modelEnd >= nowDate) {
    throw new RankingAdminError('正在進行中，不能修改')
  }

  const [overlap] = await db
    .select({ rankingId: mhRanking.rankingId })
    .from(mhRanking)
    .where(and(
      eq(mhRanking.masterId, input.master_id),
      eq(mhRanking.status, STATUS_NORMAL),
      ne(mhRanking.rankingId, rankingId),
      timeOverlapSql(startTime, endTime),
    ))
    .limit(1)
  if (overlap) throw new RankingAdminError('時間範圍重疊')

  const now = getHongKongNow()
  await db
    .update(mhRanking)
    .set({
      title: input.title,
      masterId: input.master_id,
      rewardType,
      rewardCoinType: rewardCoinType ?? 1,
      rewardValue: rewardValueToStore(rewardType, input.reward_value),
      num: input.num ?? 1,
      startTime,
      endTime,
      isRelease: input.is_release,
      updateTime: now,
    })
    .where(eq(mhRanking.rankingId, rankingId))
}

// 对齐 RankingController::delRanking（软删）
export async function delRanking(rankingId: number): Promise<void> {
  const [rankingModel] = await db.select().from(mhRanking).where(eq(mhRanking.rankingId, rankingId)).limit(1)
  if (!rankingModel) throw new RankingAdminError('數據不存在')
  if (rankingModel.isRelease == IS_RELEASE_SHOW) throw new RankingAdminError('数据未下架')

  await db
    .update(mhRanking)
    .set({ status: STATUS_DELETE, updateTime: getHongKongNow() })
    .where(eq(mhRanking.rankingId, rankingId))
}

// 对齐 RankingController::releaseRanking：abs(is_release - 1)
export async function releaseRanking(rankingId: number): Promise<void> {
  const [rankingModel] = await db.select().from(mhRanking).where(eq(mhRanking.rankingId, rankingId)).limit(1)
  if (!rankingModel) throw new RankingAdminError('數據不存在')

  const next = Math.abs(Number(rankingModel.isRelease ?? 0) - 1)
  await db
    .update(mhRanking)
    .set({ isRelease: next, updateTime: getHongKongNow() })
    .where(eq(mhRanking.rankingId, rankingId))
}

// 对齐 RankingService::getSendRewardDetail（无分页）
export async function getRankingSendReward(rankingId: number) {
  const [ranking] = await db.select().from(mhRanking).where(eq(mhRanking.rankingId, rankingId)).limit(1)
  if (!ranking) throw new RankingAdminError('數據不存在')
  if (ranking.isOpen != IS_OPEN_YES) throw new RankingAdminError('未開獎')

  const rows = await db
    .select({
      rankingRewardRecordId: mhRankingRewardRecord.rankingRewardRecordId,
      uid: mhRankingRewardRecord.uid,
      nickname: mhUser.nickname,
      code: mhUser.code,
      createTime: mhRankingRewardRecord.createTime,
    })
    .from(mhRankingRewardRecord)
    .leftJoin(mhUser, eq(mhUser.uid, mhRankingRewardRecord.uid))
    .where(eq(mhRankingRewardRecord.rankingId, rankingId))
    .orderBy(asc(mhRankingRewardRecord.rankingRewardRecordId))

  let rewardDetail: Record<string, unknown> = {}
  const rewardValueNum = Number(ranking.rewardValue)
  if (ranking.rewardType === REWARD_TYPE_INTEGRAL) {
    rewardDetail = {
      reward_type: ranking.rewardType,
      reward_coin_type: ranking.rewardCoinType,
      reward_value: rewardValueNum,
      num: ranking.num,
    }
  } else if (ranking.rewardType === REWARD_TYPE_GOODS) {
    const [goods] = await db
      .select({
        name: mhGoods.name,
        coverPic: mhGoods.coverPic,
        price: mhGoods.price,
        costPrice: mhGoods.costPrice,
        recoveryPrice: mhGoods.recoveryPrice,
        goodsType: mhGoods.goodsType,
      })
      .from(mhGoods)
      .where(and(eq(mhGoods.goodsId, rewardValueNum), eq(mhGoods.status, STATUS_NORMAL)))
      .limit(1)
    const domain = await getSourceDomainName()
    rewardDetail = {
      reward_type: ranking.rewardType,
      reward_value: rewardValueNum,
      num: ranking.num,
      name: goods ? goods.name : '',
      cover_pic: goods ? getFullPath(goods.coverPic, domain) : '',
      price: goods ? goods.price : 0,
      cost_price: goods ? goods.costPrice : 0,
      recovery_price: goods ? goods.recoveryPrice : 0,
    }
  } else if (ranking.rewardType === REWARD_TYPE_COUPON) {
    const [coupon] = await db
      .select({
        name: mhCoupon.name,
        attrType: mhCoupon.attrType,
        attrValue: mhCoupon.attrValue,
        minPrice: mhCoupon.minPrice,
        expireType: mhCoupon.expireType,
        expireDay: mhCoupon.expireDay,
      })
      .from(mhCoupon)
      .where(eq(mhCoupon.couponId, rewardValueNum))
      .limit(1)
    rewardDetail = {
      reward_type: ranking.rewardType,
      reward_value: rewardValueNum,
      num: ranking.num,
      name: coupon ? coupon.name : '',
      attr_type: coupon ? coupon.attrType : 0,
      attr_value: coupon ? coupon.attrValue : 0,
      min_price: coupon ? coupon.minPrice : 0,
      expire_type: coupon ? coupon.expireType : 0,
      expire_day: coupon ? coupon.expireDay : 0,
    }
  }

  const list = rows.map((r) => ({
    ranking_reward_record_id: r.rankingRewardRecordId,
    uid: r.uid,
    nickname: r.nickname ?? '',
    code: r.code ?? '',
    create_time: r.createTime ? formatTs(r.createTime) : '',
    reward_detail: rewardDetail,
  }))

  return { list }
}
