import { and, asc, count, desc, eq, like, ne, or, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhFlowRanking,
  mhFlowRankingReward,
  mhFlowRankingRewardRecord,
  mhGoods,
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

export class FlowRankingAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FlowRankingAdminError'
  }
}

export type FlowRankingListParams = {
  page: number
  limit: number
  title?: string
  isRelease?: number | null
  status?: number | null
}

export type FlowRewardItem = {
  ranking_num: number
  reward_type: number
  reward_coin_type?: number
  reward_value: number | string
  num?: number
}

export type FlowRankingWriteInput = {
  title: string
  start_time: string
  end_time: string
  is_release: number
  reward_list: FlowRewardItem[]
  flow_ranking_id?: number
}

function parseRequiredDatetime(raw: string): Date {
  const d = parseHongKongDatetimeLocal(raw)
  if (!d) throw new FlowRankingAdminError('start_time 格式错误')
  return d
}

function timeOverlapSql(startTime: Date, endTime: Date) {
  const startTs = toHongKongTimestamp(startTime)
  const endTs = toHongKongTimestamp(endTime)
  return or(
    and(
      sql`${mhFlowRanking.startTime} <= ${startTs}::timestamptz`,
      sql`${mhFlowRanking.endTime} >= ${endTs}::timestamptz`,
    ),
    and(
      sql`${mhFlowRanking.startTime} >= ${startTs}::timestamptz`,
      sql`${mhFlowRanking.startTime} < ${endTs}::timestamptz`,
    ),
    and(
      sql`${mhFlowRanking.endTime} > ${startTs}::timestamptz`,
      sql`${mhFlowRanking.endTime} <= ${endTs}::timestamptz`,
    ),
  )!
}

function rewardValueToStore(rewardType: number, rewardValue: number | string): string {
  if (rewardType === REWARD_TYPE_INTEGRAL) return String(yuanToFen(rewardValue))
  return String(rewardValue)
}

// 对齐 FlowRankingModel::getList
export async function getFlowRankingList(params: FlowRankingListParams) {
  const page = params.page > 0 ? params.page : 1
  const limit = params.limit > 0 ? params.limit : 20
  const title = (params.title ?? '').trim()

  const whereParts: SQL[] = []
  if (title) whereParts.push(like(mhFlowRanking.title, `%${title}%`))
  if (params.isRelease != null && [0, 1].includes(params.isRelease)) {
    whereParts.push(eq(mhFlowRanking.isRelease, params.isRelease))
  }
  if (params.status != null && [0, 1].includes(params.status)) {
    whereParts.push(eq(mhFlowRanking.status, params.status))
  }
  const where = whereParts.length > 0 ? and(...whereParts) : undefined

  const [totalRow] = await db.select({ total: count() }).from(mhFlowRanking).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select()
    .from(mhFlowRanking)
    .where(where)
    .orderBy(desc(mhFlowRanking.flowRankingId))
    .offset((page - 1) * limit)
    .limit(limit)

  const list = rows.map((r) => ({
    flow_ranking_id: r.flowRankingId,
    title: r.title,
    start_time: r.startTime ? formatTs(r.startTime) : '',
    end_time: r.endTime ? formatTs(r.endTime) : '',
    is_open: r.isOpen,
    is_release: r.isRelease,
    status: r.status,
    create_time: r.createTime ? formatTs(r.createTime) : '',
    update_time: r.updateTime ? formatTs(r.updateTime) : null,
  }))

  return { total, page, limit, list }
}

// 对齐 FlowRankingService::getRankingDetail（返回奖励数组）
export async function getFlowRankingDetail(flowRankingId: number) {
  const [model] = await db
    .select({ flowRankingId: mhFlowRanking.flowRankingId })
    .from(mhFlowRanking)
    .where(eq(mhFlowRanking.flowRankingId, flowRankingId))
    .limit(1)
  if (!model) throw new FlowRankingAdminError('數據不存在')

  const rewardList = await db
    .select({
      flowRankingRewardId: mhFlowRankingReward.flowRankingRewardId,
      rankingNum: mhFlowRankingReward.rankingNum,
      rewardType: mhFlowRankingReward.rewardType,
      rewardCoinType: mhFlowRankingReward.rewardCoinType,
      rewardValue: mhFlowRankingReward.rewardValue,
      num: mhFlowRankingReward.num,
    })
    .from(mhFlowRankingReward)
    .where(and(
      eq(mhFlowRankingReward.flowRankingId, flowRankingId),
      eq(mhFlowRankingReward.status, STATUS_NORMAL),
    ))
    .orderBy(asc(mhFlowRankingReward.rankingNum))

  const domain = await getSourceDomainName()
  const result = []
  for (const val of rewardList) {
    const item: Record<string, unknown> = {
      flow_ranking_reward_id: val.flowRankingRewardId,
      ranking_num: val.rankingNum,
      reward_type: val.rewardType,
      reward_coin_type: val.rewardCoinType,
      reward_value: val.rewardValue,
      num: val.num,
    }
    const rewardValueNum = Number(val.rewardValue)
    if (val.rewardType === REWARD_TYPE_GOODS) {
      const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, rewardValueNum)).limit(1)
      if (goods) {
        item.name = goods.name
        item.cover_pic = getFullPath(goods.coverPic, domain)
        item.price = goods.price
        item.cost_price = goods.costPrice
        item.recovery_price = goods.recoveryPrice
        item.goods_type = goods.goodsType
      }
    } else if (val.rewardType === REWARD_TYPE_COUPON) {
      const [coupon] = await db.select().from(mhCoupon).where(eq(mhCoupon.couponId, rewardValueNum)).limit(1)
      if (coupon) {
        item.name = coupon.name
        item.attr_type = coupon.attrType
        item.attr_value = coupon.attrValue
        item.min_price = coupon.minPrice
        item.expire_type = coupon.expireType
        item.expire_day = coupon.expireDay
      }
    }
    result.push(item)
  }
  return result
}

function buildRewardRows(flowRankingId: number, rewardList: FlowRewardItem[], now: Date) {
  const rewardData = []
  let initRanking = 1
  for (const val of rewardList) {
    if (initRanking != Number(val.ranking_num)) {
      throw new FlowRankingAdminError('排名奖励未连贯')
    }
    initRanking++
    rewardData.push({
      flowRankingId,
      rankingNum: Number(val.ranking_num),
      rewardType: Number(val.reward_type),
      rewardCoinType: val.reward_coin_type != null ? Number(val.reward_coin_type) : 1,
      rewardValue: rewardValueToStore(Number(val.reward_type), val.reward_value),
      num: val.num != null ? Number(val.num) : 1,
      createTime: now,
    })
  }
  // 旧：initRanking > 11 超额（排名最多 10）
  if (initRanking > 11) throw new FlowRankingAdminError('排名奖励超额')
  return rewardData
}

// 对齐 FlowRankingService::addHandle
export async function addFlowRanking(input: FlowRankingWriteInput): Promise<void> {
  const startTime = parseRequiredDatetime(input.start_time)
  const endTime = parseRequiredDatetime(input.end_time)

  const [overlap] = await db
    .select({ flowRankingId: mhFlowRanking.flowRankingId })
    .from(mhFlowRanking)
    .where(and(eq(mhFlowRanking.status, STATUS_NORMAL), timeOverlapSql(startTime, endTime)))
    .limit(1)
  if (overlap) throw new FlowRankingAdminError('時間範圍重疊')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(mhFlowRanking)
        .values({
          title: input.title,
          startTime,
          endTime,
          isRelease: input.is_release,
          createTime: now,
        })
        .returning({ flowRankingId: mhFlowRanking.flowRankingId })
      if (!inserted) throw new FlowRankingAdminError('保存失败')

      const rewardData = buildRewardRows(inserted.flowRankingId, input.reward_list, now)
      await tx.insert(mhFlowRankingReward).values(rewardData)
    })
  } catch (e) {
    if (e instanceof FlowRankingAdminError) throw e
    throw new FlowRankingAdminError('失败')
  }
}

// 对齐 FlowRankingService::editHandle
export async function editFlowRanking(input: FlowRankingWriteInput): Promise<void> {
  const flowRankingId = Number(input.flow_ranking_id)
  const [flowRankingModel] = await db
    .select()
    .from(mhFlowRanking)
    .where(eq(mhFlowRanking.flowRankingId, flowRankingId))
    .limit(1)
  if (!flowRankingModel) throw new FlowRankingAdminError('數據不存在')
  if (flowRankingModel.isRelease != IS_RELEASE_HIDE) throw new FlowRankingAdminError('数据未下架')
  if (flowRankingModel.status == STATUS_DELETE) throw new FlowRankingAdminError('該數據已被刪除')
  if (flowRankingModel.isOpen == IS_OPEN_YES) throw new FlowRankingAdminError('排行榜獎勵已發放')

  const startTime = parseRequiredDatetime(input.start_time)
  const endTime = parseRequiredDatetime(input.end_time)
  const [overlap] = await db
    .select({ flowRankingId: mhFlowRanking.flowRankingId })
    .from(mhFlowRanking)
    .where(and(
      eq(mhFlowRanking.status, STATUS_NORMAL),
      ne(mhFlowRanking.flowRankingId, flowRankingId),
      timeOverlapSql(startTime, endTime),
    ))
    .limit(1)
  if (overlap) throw new FlowRankingAdminError('時間範圍重疊')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhFlowRankingReward)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhFlowRankingReward.flowRankingId, flowRankingId))

      await tx
        .update(mhFlowRanking)
        .set({
          title: input.title,
          startTime,
          endTime,
          isRelease: input.is_release,
          updateTime: now,
        })
        .where(eq(mhFlowRanking.flowRankingId, flowRankingId))

      const rewardData = buildRewardRows(flowRankingId, input.reward_list, now)
      await tx.insert(mhFlowRankingReward).values(rewardData)
    })
  } catch (e) {
    if (e instanceof FlowRankingAdminError) throw e
    throw new FlowRankingAdminError('失败')
  }
}

export async function delFlowRanking(flowRankingId: number): Promise<void> {
  const [model] = await db
    .select()
    .from(mhFlowRanking)
    .where(eq(mhFlowRanking.flowRankingId, flowRankingId))
    .limit(1)
  if (!model) throw new FlowRankingAdminError('數據不存在')
  if (model.isRelease == IS_RELEASE_SHOW) throw new FlowRankingAdminError('数据未下架')

  await db
    .update(mhFlowRanking)
    .set({ status: STATUS_DELETE, updateTime: getHongKongNow() })
    .where(eq(mhFlowRanking.flowRankingId, flowRankingId))
}

export async function releaseFlowRanking(flowRankingId: number): Promise<void> {
  const [model] = await db
    .select()
    .from(mhFlowRanking)
    .where(eq(mhFlowRanking.flowRankingId, flowRankingId))
    .limit(1)
  if (!model) throw new FlowRankingAdminError('數據不存在')

  const next = Math.abs(Number(model.isRelease ?? 0) - 1)
  await db
    .update(mhFlowRanking)
    .set({ isRelease: next, updateTime: getHongKongNow() })
    .where(eq(mhFlowRanking.flowRankingId, flowRankingId))
}

// 对齐 FlowRankingService::getSendRewardDetail（分页）
export async function getFlowRankingSendReward(page: number, limit: number, flowRankingId: number) {
  const [flowRanking] = await db
    .select()
    .from(mhFlowRanking)
    .where(eq(mhFlowRanking.flowRankingId, flowRankingId))
    .limit(1)
  if (!flowRanking) throw new FlowRankingAdminError('數據不存在')
  if (flowRanking.isOpen != IS_OPEN_YES) throw new FlowRankingAdminError('未開獎')

  const p = page > 0 ? page : 1
  const lim = limit > 0 ? limit : 20

  const [totalRow] = await db
    .select({ total: count() })
    .from(mhFlowRankingRewardRecord)
    .where(eq(mhFlowRankingRewardRecord.flowRankingId, flowRankingId))
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      flowRankingRewardRecordId: mhFlowRankingRewardRecord.flowRankingRewardRecordId,
      uid: mhFlowRankingRewardRecord.uid,
      nickname: mhUser.nickname,
      code: mhUser.code,
      rankingNum: mhFlowRankingRewardRecord.rankingNum,
      customData: mhFlowRankingRewardRecord.customData,
      createTime: mhFlowRankingRewardRecord.createTime,
    })
    .from(mhFlowRankingRewardRecord)
    .leftJoin(mhUser, eq(mhUser.uid, mhFlowRankingRewardRecord.uid))
    .where(eq(mhFlowRankingRewardRecord.flowRankingId, flowRankingId))
    .orderBy(asc(mhFlowRankingRewardRecord.rankingNum), asc(mhFlowRankingRewardRecord.flowRankingRewardRecordId))
    .offset((p - 1) * lim)
    .limit(lim)

  const domain = await getSourceDomainName()
  const list = []
  for (const val of rows) {
    let rewardDetail: Record<string, unknown> = {}
    let customData: Record<string, unknown> | null = null
    try {
      customData = val.customData ? JSON.parse(val.customData) as Record<string, unknown> : null
    } catch {
      customData = null
    }
    if (customData) {
      const rewardType = Number(customData.reward_type)
      const rewardValueNum = Number(customData.reward_value)
      if (rewardType === REWARD_TYPE_INTEGRAL) {
        rewardDetail = {
          reward_type: rewardType,
          reward_coin_type: customData.reward_coin_type ?? 1,
          reward_value: rewardValueNum,
          num: customData.num ?? 1,
        }
      } else if (rewardType === REWARD_TYPE_GOODS) {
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
        rewardDetail = {
          reward_type: rewardType,
          reward_value: rewardValueNum,
          num: customData.num ?? 1,
          name: goods ? goods.name : '',
          cover_pic: goods ? getFullPath(goods.coverPic, domain) : '',
          price: goods ? goods.price : 0,
          cost_price: goods ? goods.costPrice : 0,
          recovery_price: goods ? goods.recoveryPrice : 0,
        }
      } else if (rewardType === REWARD_TYPE_COUPON) {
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
          reward_type: rewardType,
          reward_value: rewardValueNum,
          num: customData.num ?? 1,
          name: coupon ? coupon.name : '',
          attr_type: coupon ? coupon.attrType : 0,
          attr_value: coupon ? coupon.attrValue : 0,
          min_price: coupon ? coupon.minPrice : 0,
          expire_type: coupon ? coupon.expireType : 0,
          expire_day: coupon ? coupon.expireDay : 0,
        }
      }
    }
    list.push({
      flow_ranking_reward_record_id: val.flowRankingRewardRecordId,
      uid: val.uid,
      nickname: val.nickname ?? '',
      code: val.code ?? '',
      ranking_num: val.rankingNum,
      create_time: val.createTime ? formatTs(val.createTime) : '',
      reward_detail: rewardDetail,
    })
  }

  return { total, page: p, limit: lim, list }
}
