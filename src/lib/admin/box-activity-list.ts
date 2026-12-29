import { and, count, desc, eq, inArray, like, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhBoxActivity,
  mhBoxActivityBind,
  mhBoxActivityReward,
  mhCoupon,
  mhGoods,
  mhStages,
} from '@/db/schema'
import {
  BOX_TYPE_BOUNDLESS,
  BOX_TYPE_STAGES,
  REWARD_TYPE_COUPON,
  REWARD_TYPE_GOODS,
  REWARD_TYPE_GUARANTEE,
  REWARD_TYPE_INTEGRAL,
  REWARD_TYPE_PERCENTAGE,
  STATUS_NORMAL,
  formatTs,
  num,
} from '@/lib/admin/box-activity-shared'

// reward_value 库内 varchar，join bigint 主键时显式转换
const rewardValueAsBigint = sql`${mhBoxActivityReward.rewardValue}::bigint`

export type BoxActivityListParams = {
  box_type: number
  page: number
  limit: number
  name?: string
  box_name?: string
  is_release?: number | null
  status?: number | null
}

// 对齐 BoxActivityModel::getBoxIdsByName
async function getBoxIdsByName(boxName: string, boxType: number): Promise<number[]> {
  if (boxType === BOX_TYPE_BOUNDLESS) {
    const rows = await db
      .select({ id: mhBoxActivityBind.boxActivityId })
      .from(mhBoxActivityBind)
      .leftJoin(mhBoundless, eq(mhBoundless.boundlessId, mhBoxActivityBind.masterId))
      .where(and(eq(mhBoundless.status, STATUS_NORMAL), like(mhBoundless.name, `%${boxName}%`)))
    return rows.map((r) => r.id)
  }
  if (boxType === BOX_TYPE_STAGES) {
    const rows = await db
      .select({ id: mhBoxActivityBind.boxActivityId })
      .from(mhBoxActivityBind)
      .leftJoin(mhStages, eq(mhStages.stagesId, mhBoxActivityBind.masterId))
      .where(and(eq(mhStages.status, STATUS_NORMAL), like(mhStages.name, `%${boxName}%`)))
    return rows.map((r) => r.id)
  }
  return []
}

// 对齐 BoxActivityModel::getList
export async function getBoxActivityList(params: BoxActivityListParams) {
  const page = params.page
  const limit = params.limit
  const name = (params.name ?? '').trim()
  const boxName = (params.box_name ?? '').trim()

  const whereParts: SQL[] = [eq(mhBoxActivity.boxType, params.box_type)]
  if (name) whereParts.push(like(mhBoxActivity.name, `%${name}%`))
  if (params.is_release === 0 || params.is_release === 1) {
    whereParts.push(eq(mhBoxActivity.isRelease, params.is_release))
  }
  if (params.status === 0 || params.status === 1) {
    whereParts.push(eq(mhBoxActivity.status, params.status))
  }

  if (boxName) {
    const boxActivityIds = await getBoxIdsByName(boxName, params.box_type)
    if (!boxActivityIds.length) {
      return { total: 0, page, limit, list: [] as Record<string, unknown>[] }
    }
    whereParts.push(inArray(mhBoxActivity.boxActivityId, boxActivityIds))
  }

  const whereClause = and(...whereParts)!

  const [countRow] = await db.select({ total: count() }).from(mhBoxActivity).where(whereClause)
  const rows = await db
    .select({
      boxActivityId: mhBoxActivity.boxActivityId,
      name: mhBoxActivity.name,
      icon: mhBoxActivity.icon,
      boxType: mhBoxActivity.boxType,
      rewardType: mhBoxActivity.rewardType,
      rewardCoinType: mhBoxActivity.rewardCoinType,
      isRelease: mhBoxActivity.isRelease,
      releaseTime: mhBoxActivity.releaseTime,
      status: mhBoxActivity.status,
      createTime: mhBoxActivity.createTime,
    })
    .from(mhBoxActivity)
    .where(whereClause)
    .orderBy(desc(mhBoxActivity.boxActivityId))
    .offset((page - 1) * limit)
    .limit(limit)

  const list = rows.map((r) => ({
    box_activity_id: r.boxActivityId,
    name: r.name,
    icon: r.icon,
    box_type: r.boxType,
    reward_type: r.rewardType,
    reward_coin_type: r.rewardCoinType,
    is_release: r.isRelease,
    release_time: r.releaseTime ? formatTs(r.releaseTime) : null,
    status: r.status,
    create_time: r.createTime ? formatTs(r.createTime) : null,
  }))

  return {
    total: Number(countRow?.total ?? 0),
    page,
    limit,
    list,
  }
}

async function loadRewardList(boxActivityId: number, rewardType: number) {
  if (rewardType === REWARD_TYPE_PERCENTAGE || rewardType === REWARD_TYPE_INTEGRAL) {
    const rows = await db
      .select({
        rewardCondition: mhBoxActivityReward.rewardCondition,
        rewardValue: mhBoxActivityReward.rewardValue,
        maxRewardNum: mhBoxActivityReward.maxRewardNum,
      })
      .from(mhBoxActivityReward)
      .where(and(
        eq(mhBoxActivityReward.boxActivityId, boxActivityId),
        eq(mhBoxActivityReward.status, STATUS_NORMAL),
      ))
    return rows.map((r) => ({
      reward_condition: r.rewardCondition,
      reward_value: num(r.rewardValue), // 接口仍回数字，对齐旧 PHP
      max_reward_num: r.maxRewardNum,
    }))
  }

  if (rewardType === REWARD_TYPE_GOODS) {
    const rows = await db
      .select({
        rewardCondition: mhBoxActivityReward.rewardCondition,
        rewardValue: mhBoxActivityReward.rewardValue,
        maxRewardNum: mhBoxActivityReward.maxRewardNum,
        name: mhGoods.name,
        price: mhGoods.price,
        costPrice: mhGoods.costPrice,
        recoveryPrice: mhGoods.recoveryPrice,
        goodsType: mhGoods.goodsType,
      })
      .from(mhBoxActivityReward)
      .leftJoin(mhGoods, eq(mhGoods.goodsId, rewardValueAsBigint))
      .where(and(
        eq(mhBoxActivityReward.boxActivityId, boxActivityId),
        eq(mhBoxActivityReward.status, STATUS_NORMAL),
      ))
    return rows.map((r) => ({
      reward_condition: r.rewardCondition,
      reward_value: num(r.rewardValue),
      max_reward_num: r.maxRewardNum,
      name: r.name ?? null,
      price: r.price ?? null,
      cost_price: r.costPrice ?? null,
      recovery_price: r.recoveryPrice ?? null,
      goods_type: r.goodsType ?? null,
    }))
  }

  if (rewardType === REWARD_TYPE_COUPON) {
    const rows = await db
      .select({
        rewardCondition: mhBoxActivityReward.rewardCondition,
        rewardValue: mhBoxActivityReward.rewardValue,
        num: mhBoxActivityReward.num,
        maxRewardNum: mhBoxActivityReward.maxRewardNum,
        name: mhCoupon.name,
        attrType: mhCoupon.attrType,
        attrValue: mhCoupon.attrValue,
        minPrice: mhCoupon.minPrice,
        expireType: mhCoupon.expireType,
        expireDay: mhCoupon.expireDay,
      })
      .from(mhBoxActivityReward)
      .leftJoin(mhCoupon, eq(mhCoupon.couponId, rewardValueAsBigint))
      .where(and(
        eq(mhBoxActivityReward.boxActivityId, boxActivityId),
        eq(mhBoxActivityReward.status, STATUS_NORMAL),
      ))
    return rows.map((r) => ({
      reward_condition: r.rewardCondition,
      reward_value: num(r.rewardValue),
      num: r.num,
      max_reward_num: r.maxRewardNum,
      name: r.name ?? null,
      attr_type: r.attrType ?? null,
      attr_value: r.attrValue ?? null,
      min_price: r.minPrice ?? null,
      expire_type: r.expireType ?? null,
      expire_day: r.expireDay ?? null,
    }))
  }

  if (rewardType === REWARD_TYPE_GUARANTEE) {
    const rows = await db
      .select({
        rewardCondition: mhBoxActivityReward.rewardCondition,
        rewardValue: mhBoxActivityReward.rewardValue,
        maxRewardNum: mhBoxActivityReward.maxRewardNum,
        coherentNum: mhBoxActivityReward.coherentNum,
        name: mhGoods.name,
        price: mhGoods.price,
        costPrice: mhGoods.costPrice,
        recoveryPrice: mhGoods.recoveryPrice,
      })
      .from(mhBoxActivityReward)
      .leftJoin(mhGoods, eq(mhGoods.goodsId, rewardValueAsBigint))
      .where(and(
        eq(mhBoxActivityReward.boxActivityId, boxActivityId),
        eq(mhBoxActivityReward.status, STATUS_NORMAL),
      ))
    return rows.map((r) => ({
      reward_condition: r.rewardCondition,
      reward_value: num(r.rewardValue),
      max_reward_num: r.maxRewardNum,
      coherent_num: r.coherentNum,
      name: r.name ?? null,
      price: r.price ?? null,
      cost_price: r.costPrice ?? null,
      recovery_price: r.recoveryPrice ?? null,
    }))
  }

  return []
}

// 对齐 BoxActivityService::detailHandle
export async function getBoxActivityDetail(boxActivityId: number) {
  const [model] = await db
    .select()
    .from(mhBoxActivity)
    .where(eq(mhBoxActivity.boxActivityId, boxActivityId))
    .limit(1)
  if (!model) return null

  let boxList: Record<string, unknown>[] = []
  let rewardList: Record<string, unknown>[] = []

  if (model.boxType === BOX_TYPE_BOUNDLESS) {
    const boxes = await db
      .select({
        boundlessId: mhBoundless.boundlessId,
        name: mhBoundless.name,
        coverPic: mhBoundless.coverPic,
        profitRate: mhBoundless.profitRate,
      })
      .from(mhBoxActivityBind)
      .leftJoin(mhBoundless, eq(mhBoundless.boundlessId, mhBoxActivityBind.masterId))
      .where(and(
        eq(mhBoxActivityBind.boxActivityId, boxActivityId),
        eq(mhBoxActivityBind.status, STATUS_NORMAL),
        eq(mhBoundless.status, STATUS_NORMAL),
      ))
    boxList = boxes.map((b) => ({
      boundless_id: b.boundlessId,
      name: b.name,
      cover_pic: b.coverPic,
      profit_rate: b.profitRate,
    }))
    rewardList = await loadRewardList(boxActivityId, model.rewardType)
  } else if (model.boxType === BOX_TYPE_STAGES) {
    const boxes = await db
      .select({
        stagesId: mhStages.stagesId,
        name: mhStages.name,
        coverPic: mhStages.coverPic,
        profitRate: mhStages.profitRate,
      })
      .from(mhBoxActivityBind)
      .leftJoin(mhStages, eq(mhStages.stagesId, mhBoxActivityBind.masterId))
      .where(and(
        eq(mhBoxActivityBind.boxActivityId, boxActivityId),
        eq(mhBoxActivityBind.status, STATUS_NORMAL),
        eq(mhStages.status, STATUS_NORMAL),
      ))
    boxList = boxes.map((b) => ({
      stages_id: b.stagesId,
      name: b.name,
      cover_pic: b.coverPic,
      profit_rate: b.profitRate,
    }))
    // 闯关详情 PHP 无保底分支；非保底类型仍按 reward_type 拉奖励
    if (model.rewardType !== REWARD_TYPE_GUARANTEE) {
      rewardList = await loadRewardList(boxActivityId, model.rewardType)
    }
  }

  return {
    box_activity_id: model.boxActivityId,
    name: model.name,
    icon: model.icon,
    box_type: model.boxType,
    reward_type: model.rewardType,
    reward_coin_type: model.rewardCoinType,
    is_release: model.isRelease,
    release_time: model.releaseTime ? formatTs(model.releaseTime) : null,
    status: model.status,
    create_time: model.createTime ? formatTs(model.createTime) : null,
    box_list: boxList,
    reward_list: rewardList,
  }
}
