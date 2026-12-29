import { and, asc, eq, inArray, ne } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhBoundlessPrize,
  mhBoxActivity,
  mhBoxActivityBind,
  mhBoxActivityReward,
  mhGoods,
  mhStages,
  mhStagesBarrier,
  mhStagesBarrierPrize,
} from '@/db/schema'
import { updateBoundlessPlayType } from '@/lib/admin/boundless-shared'
import {
  BOX_TYPE_BOUNDLESS,
  BOX_TYPE_STAGES,
  BoxActivityAdminError,
  IS_RELEASE_HIDE,
  IS_RELEASE_SHOW,
  REWARD_COIN_TYPE_BOX_COIN,
  REWARD_COIN_TYPE_INTEGRAL,
  REWARD_TYPE_COUPON,
  REWARD_TYPE_GOODS,
  REWARD_TYPE_GUARANTEE,
  REWARD_TYPE_INTEGRAL,
  REWARD_TYPE_PERCENTAGE,
  STATUS_DELETE,
  STATUS_NORMAL,
  acquireBoxActivityLock,
  num,
} from '@/lib/admin/box-activity-shared'
import { updateStagesPlayType } from '@/lib/admin/stages-shared'
import { fenToYuan, intToPercentage } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'

export { BoxActivityAdminError }

export type RewardInput = {
  reward_condition: number
  reward_value: number
  max_reward_num: number
  num?: number
  coherent_num?: number
}

export type BoxActivityWriteParams = {
  name: string
  icon?: string
  box_type: number
  reward_type: number
  reward_coin_type?: number
  is_release: number
  box_list: number[]
  reward_list: RewardInput[]
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// 对齐 BoxActivityService::isSameBoxRelease + BoxActivityModel::checkSameBoxRelease
export async function isSameBoxRelease(
  boxActivityId: number,
  boxType: number,
  tx?: Tx,
): Promise<number | null> {
  const q = tx ?? db
  const binds = await q
    .select({ masterId: mhBoxActivityBind.masterId })
    .from(mhBoxActivityBind)
    .where(and(
      eq(mhBoxActivityBind.boxActivityId, boxActivityId),
      eq(mhBoxActivityBind.status, STATUS_NORMAL),
    ))
  const boxIds = binds.map((b) => b.masterId)
  if (!boxIds.length) return null

  const [hit] = await q
    .select({ id: mhBoxActivity.boxActivityId })
    .from(mhBoxActivity)
    .leftJoin(mhBoxActivityBind, eq(mhBoxActivityBind.boxActivityId, mhBoxActivity.boxActivityId))
    .where(and(
      inArray(mhBoxActivityBind.masterId, boxIds),
      eq(mhBoxActivityBind.status, STATUS_NORMAL),
      eq(mhBoxActivity.boxType, boxType),
      eq(mhBoxActivity.isRelease, IS_RELEASE_SHOW),
      eq(mhBoxActivity.status, STATUS_NORMAL),
      ne(mhBoxActivity.boxActivityId, boxActivityId),
    ))
    .limit(1)
  return hit?.id ?? null
}

// 对齐 BoxActivityService::computeBoxActivityProfit（fenToYuan 默认 scale=null）
export async function computeBoxActivityProfit(
  boxId: number,
  boxType: number,
  rewardType: number,
  rewardList: RewardInput[],
): Promise<number> {
  if (rewardType === REWARD_TYPE_COUPON || rewardType === REWARD_TYPE_GUARANTEE) {
    return 0
  }

  let profitRate = 0

  if (boxType === BOX_TYPE_BOUNDLESS) {
    const [boundless] = await db
      .select({
        price: mhBoundless.price,
        discountsRate: mhBoundless.discountsRate,
      })
      .from(mhBoundless)
      .where(eq(mhBoundless.boundlessId, boxId))
      .limit(1)
    if (!boundless) throw new BoxActivityAdminError('未找到盒子')

    const prizeList = await db
      .select({
        level: mhBoundlessPrize.level,
        probability: mhBoundlessPrize.probability,
        costPrice: mhGoods.costPrice,
      })
      .from(mhBoundlessPrize)
      .innerJoin(mhGoods, eq(mhGoods.goodsId, mhBoundlessPrize.goodsId))
      .where(and(
        eq(mhBoundlessPrize.boundlessId, boxId),
        eq(mhBoundlessPrize.status, STATUS_NORMAL),
      ))
    if (!prizeList.length) throw new BoxActivityAdminError('未找到赏品')

    const rewardLevelKey = new Map<number, RewardInput>()
    for (const r of rewardList) rewardLevelKey.set(Number(r.reward_condition), r)

    let singleCost = 0
    for (const v of prizeList) {
      const probability = intToPercentage(v.probability)
      const costPrice = num(v.costPrice)
      const reward = rewardLevelKey.get(v.level)
      if (reward) {
        if (rewardType === REWARD_TYPE_PERCENTAGE) {
          singleCost += fenToYuan(costPrice + costPrice * num(reward.reward_value) / 100, null) * probability / 100
        } else if (rewardType === REWARD_TYPE_INTEGRAL) {
          singleCost += fenToYuan(costPrice + num(reward.reward_value) * 100, null) * probability / 100
        } else if (rewardType === REWARD_TYPE_GOODS) {
          const [goods] = await db
            .select({ costPrice: mhGoods.costPrice })
            .from(mhGoods)
            .where(eq(mhGoods.goodsId, num(reward.reward_value)))
            .limit(1)
          singleCost += fenToYuan(costPrice + num(goods?.costPrice), null) * probability / 100
        }
      } else {
        singleCost += fenToYuan(costPrice, null) * probability / 100
      }
    }

    const discountsRate = num(boundless.discountsRate)
    if (discountsRate > 0) {
      const revenue = fenToYuan(boundless.price, null) * discountsRate / 10
      const profit = Math.round((revenue - singleCost) * 100) / 100
      profitRate = Math.round((profit / revenue) * 100 * 100) / 100
    } else {
      const revenue = fenToYuan(boundless.price, null)
      const profit = Math.round((revenue - singleCost) * 100) / 100
      profitRate = Math.round((profit / revenue) * 100 * 100) / 100
    }
  } else if (boxType === BOX_TYPE_STAGES) {
    const [stages] = await db
      .select({ price: mhStages.price })
      .from(mhStages)
      .where(eq(mhStages.stagesId, boxId))
      .limit(1)
    if (!stages) throw new BoxActivityAdminError('未找到盒子')

    const barrierList = await db
      .select({
        stagesBarrierId: mhStagesBarrier.stagesBarrierId,
        barrierNum: mhStagesBarrier.barrierNum,
      })
      .from(mhStagesBarrier)
      .where(and(
        eq(mhStagesBarrier.stagesId, boxId),
        eq(mhStagesBarrier.status, STATUS_NORMAL),
      ))
      .orderBy(asc(mhStagesBarrier.barrierNum))
    if (!barrierList.length) throw new BoxActivityAdminError('未找到赏品')

    const barriersWithGoods = []
    for (const barrier of barrierList) {
      const goodsList = await db
        .select({
          probability: mhStagesBarrierPrize.probability,
          isPass: mhStagesBarrierPrize.isPass,
          costPrice: mhGoods.costPrice,
        })
        .from(mhStagesBarrierPrize)
        .leftJoin(mhGoods, eq(mhGoods.goodsId, mhStagesBarrierPrize.goodsId))
        .where(and(
          eq(mhStagesBarrierPrize.stagesBarrierId, barrier.stagesBarrierId),
          eq(mhStagesBarrierPrize.status, STATUS_NORMAL),
        ))
      barriersWithGoods.push({ ...barrier, goods_list: goodsList })
    }

    let tem = 1
    let singleCost = 0
    let passProbability = 0
    const lastBarrierKey = barriersWithGoods.length - 1
    const firstReward = rewardList[0]

    for (let barrierKey = 0; barrierKey < barriersWithGoods.length; barrierKey++) {
      const barrierVal = barriersWithGoods[barrierKey]!
      tem = passProbability > 0 ? tem * passProbability / 100 : 1
      passProbability = 0
      for (const prize of barrierVal.goods_list) {
        const probability = intToPercentage(prize.probability)
        if (prize.isPass === 1) passProbability += probability

        const costPrice = num(prize.costPrice)
        if (lastBarrierKey === barrierKey) {
          if (rewardType === REWARD_TYPE_PERCENTAGE && firstReward) {
            singleCost += fenToYuan(costPrice + costPrice * num(firstReward.reward_value) / 100, null) * tem * probability / 100
          } else if (rewardType === REWARD_TYPE_INTEGRAL && firstReward) {
            singleCost += fenToYuan(costPrice + num(firstReward.reward_value) * 100, null) * tem * probability / 100
          } else if (rewardType === REWARD_TYPE_GOODS && firstReward) {
            const [goods] = await db
              .select({ costPrice: mhGoods.costPrice })
              .from(mhGoods)
              .where(eq(mhGoods.goodsId, num(firstReward.reward_value)))
              .limit(1)
            singleCost += fenToYuan(costPrice + num(goods?.costPrice), null) * tem * probability / 100
          }
        } else if (barrierVal.barrierNum > 1) {
          singleCost += fenToYuan(costPrice, null) * tem * probability / 100
        } else {
          singleCost += fenToYuan(costPrice, null) * probability / 100
        }
      }
    }

    const revenue = fenToYuan(stages.price, null)
    const profit = Math.round((revenue - singleCost) * 100) / 100
    profitRate = Math.round((profit / revenue) * 100 * 100) / 100
  }

  return profitRate
}

// 对齐 BoxActivityService::boxActivityProfitHandle
export async function boxActivityProfitHandle(
  boxType: number,
  rewardType: number,
  boxList: number[],
  rewardList: RewardInput[],
) {
  const data: Array<{ id: number, activity_profit_rate: number }> = []
  for (const boxId of boxList) {
    const activityProfitRate = await computeBoxActivityProfit(boxId, boxType, rewardType, rewardList)
    data.push({ id: boxId, activity_profit_rate: activityProfitRate })
  }
  return data
}

function assertRewardCoinType(rewardType: number, rewardCoinType: number | undefined) {
  if (
    (rewardType === REWARD_TYPE_PERCENTAGE || rewardType === REWARD_TYPE_INTEGRAL)
    && rewardCoinType !== REWARD_COIN_TYPE_INTEGRAL
    && rewardCoinType !== REWARD_COIN_TYPE_BOX_COIN
  ) {
    throw new BoxActivityAdminError('参数错误')
  }
}

async function applyPlayTypeForGoods(
  tx: Tx,
  boxType: number,
  addGoodsIds: number[],
  delGoodsIds: number[],
  now: Date,
) {
  if (boxType === BOX_TYPE_BOUNDLESS) {
    await updateBoundlessPlayType(tx, { addGoodsIds, delGoodsIds }, now)
  } else if (boxType === BOX_TYPE_STAGES) {
    await updateStagesPlayType(tx, { addGoodsIds, delGoodsIds }, now)
  }
}

// 对齐 BoxActivityService::addHandle
export async function addBoxActivity(params: BoxActivityWriteParams): Promise<void> {
  assertRewardCoinType(params.reward_type, params.reward_coin_type)
  await acquireBoxActivityLock()

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhBoxActivity)
        .values({
          name: params.name,
          icon: params.icon ?? '',
          boxType: params.box_type,
          rewardType: params.reward_type,
          rewardCoinType: params.reward_coin_type ?? 0,
          isRelease: params.is_release,
          releaseTime: now,
          createTime: now,
        })
        .returning({ boxActivityId: mhBoxActivity.boxActivityId })
      if (!model) throw new Error('box_activity_save_fail')

      if (params.box_list.length) {
        await tx.insert(mhBoxActivityBind).values(
          params.box_list.map((boxId) => ({
            boxActivityId: model.boxActivityId,
            masterId: boxId,
            createTime: now,
          })),
        )
      }

      if (params.reward_list.length) {
        await tx.insert(mhBoxActivityReward).values(
          params.reward_list.map((reward) => ({
            boxActivityId: model.boxActivityId,
            rewardCondition: Number(reward.reward_condition),
            rewardValue: String(Math.trunc(num(reward.reward_value))), // 库列 varchar
            maxRewardNum: Number(reward.max_reward_num),
            num: reward.num !== undefined ? Number(reward.num) : 1,
            coherentNum: reward.coherent_num !== undefined ? Number(reward.coherent_num) : 0,
            createTime: now,
          })),
        )
      }

      if (params.is_release === IS_RELEASE_SHOW) {
        const sameActivityId = await isSameBoxRelease(model.boxActivityId, params.box_type, tx)
        if (sameActivityId) {
          throw new BoxActivityAdminError(`上架盒子中与其它活动ID相同:${sameActivityId}`)
        }
      }

      if (params.reward_type === REWARD_TYPE_GOODS) {
        const addGoodsIds = params.reward_list.map((r) => num(r.reward_value)).filter((id) => id > 0)
        await applyPlayTypeForGoods(tx, params.box_type, addGoodsIds, [], now)
      }
    })
  } catch (e) {
    if (e instanceof BoxActivityAdminError) throw e
    console.error('[box-activity/add]', e)
    throw new BoxActivityAdminError('失败')
  }
}

// 对齐 BoxActivityService::editHandle + Controller 下架校验
export async function editBoxActivity(
  boxActivityId: number,
  params: BoxActivityWriteParams,
): Promise<void> {
  const [model] = await db
    .select()
    .from(mhBoxActivity)
    .where(eq(mhBoxActivity.boxActivityId, boxActivityId))
    .limit(1)
  if (!model) throw new BoxActivityAdminError('数据不存在')
  if (model.isRelease !== IS_RELEASE_HIDE) {
    throw new BoxActivityAdminError('请先下架后再操作')
  }

  assertRewardCoinType(params.reward_type, params.reward_coin_type)
  await acquireBoxActivityLock()

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhBoxActivityBind)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(and(
          eq(mhBoxActivityBind.boxActivityId, boxActivityId),
          eq(mhBoxActivityBind.status, STATUS_NORMAL),
        ))

      // 软删奖励前收集旧商品 id（仅原活动为商品奖励时）
      const delGoodsRows = model.rewardType === REWARD_TYPE_GOODS
        ? await tx
          .select({ rewardValue: mhBoxActivityReward.rewardValue })
          .from(mhBoxActivityReward)
          .where(and(
            eq(mhBoxActivityReward.boxActivityId, boxActivityId),
            eq(mhBoxActivityReward.status, STATUS_NORMAL),
          ))
        : []

      await tx
        .update(mhBoxActivityReward)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(and(
          eq(mhBoxActivityReward.boxActivityId, boxActivityId),
          eq(mhBoxActivityReward.status, STATUS_NORMAL),
        ))

      await tx
        .update(mhBoxActivity)
        .set({
          name: params.name,
          icon: params.icon ?? '',
          boxType: params.box_type,
          rewardType: params.reward_type,
          rewardCoinType: params.reward_coin_type ?? 0,
          isRelease: params.is_release,
          releaseTime: now,
          updateTime: now,
        })
        .where(eq(mhBoxActivity.boxActivityId, boxActivityId))

      if (params.box_list.length) {
        await tx.insert(mhBoxActivityBind).values(
          params.box_list.map((boxId) => ({
            boxActivityId,
            masterId: boxId,
            createTime: now,
          })),
        )
      }

      if (params.reward_list.length) {
        await tx.insert(mhBoxActivityReward).values(
          params.reward_list.map((reward) => ({
            boxActivityId,
            rewardCondition: Number(reward.reward_condition),
            rewardValue: String(Math.trunc(num(reward.reward_value))), // 库列 varchar
            maxRewardNum: Number(reward.max_reward_num),
            num: reward.num !== undefined ? Number(reward.num) : 1,
            coherentNum: reward.coherent_num !== undefined ? Number(reward.coherent_num) : 0,
            createTime: now,
          })),
        )
      }

      if (params.is_release === IS_RELEASE_SHOW) {
        const sameActivityId = await isSameBoxRelease(boxActivityId, params.box_type, tx)
        if (sameActivityId) {
          throw new BoxActivityAdminError(`上架盒子中与其它活动ID相同:${sameActivityId}`)
        }
      }

      const addGoodsIds = params.reward_type === REWARD_TYPE_GOODS
        ? params.reward_list.map((r) => num(r.reward_value)).filter((id) => id > 0)
        : []
      const delGoodsIds = delGoodsRows.map((r) => num(r.rewardValue)).filter((id) => id > 0)
      // PHP edit 始终调用 updatePlayType（即使 add/del 皆空）
      await applyPlayTypeForGoods(tx, params.box_type, addGoodsIds, delGoodsIds, now)
    })
  } catch (e) {
    if (e instanceof BoxActivityAdminError) throw e
    console.error('[box-activity/edit]', e)
    throw new BoxActivityAdminError('失败')
  }
}

// 对齐 BoxActivityController::releaseBoxActivity
export async function releaseBoxActivity(boxActivityId: number): Promise<void> {
  await acquireBoxActivityLock()

  const [model] = await db
    .select()
    .from(mhBoxActivity)
    .where(eq(mhBoxActivity.boxActivityId, boxActivityId))
    .limit(1)
  if (!model) throw new BoxActivityAdminError('数据不存在')

  const isRelease = Math.abs(model.isRelease - 1)
  if (isRelease === IS_RELEASE_SHOW) {
    const sameActivityId = await isSameBoxRelease(model.boxActivityId, model.boxType)
    if (sameActivityId) {
      throw new BoxActivityAdminError(`上架盒子中与其它活动ID相同:${sameActivityId}`)
    }
  }

  const now = getHongKongNow()
  await db
    .update(mhBoxActivity)
    .set({
      isRelease,
      releaseTime: now,
      updateTime: now,
    })
    .where(eq(mhBoxActivity.boxActivityId, boxActivityId))
}

// 对齐 BoxActivityController::delBoxActivity（软删活动+奖励，不删 binds）
export async function delBoxActivity(boxActivityId: number): Promise<void> {
  const [model] = await db
    .select()
    .from(mhBoxActivity)
    .where(eq(mhBoxActivity.boxActivityId, boxActivityId))
    .limit(1)
  if (!model) throw new BoxActivityAdminError('数据不存在')
  if (model.isRelease === IS_RELEASE_SHOW) {
    throw new BoxActivityAdminError('请先下架后再操作')
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const delGoodsRows = model.rewardType === REWARD_TYPE_GOODS
        ? await tx
          .select({ rewardValue: mhBoxActivityReward.rewardValue })
          .from(mhBoxActivityReward)
          .where(and(
            eq(mhBoxActivityReward.boxActivityId, boxActivityId),
            eq(mhBoxActivityReward.status, STATUS_NORMAL),
          ))
        : []

      await tx
        .update(mhBoxActivity)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhBoxActivity.boxActivityId, boxActivityId))

      await tx
        .update(mhBoxActivityReward)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(and(
          eq(mhBoxActivityReward.boxActivityId, boxActivityId),
          eq(mhBoxActivityReward.status, STATUS_NORMAL),
        ))

      const delGoodsIds = delGoodsRows.map((r) => num(r.rewardValue)).filter((id) => id > 0)
      await applyPlayTypeForGoods(tx, model.boxType, [], delGoodsIds, now)
    })
  } catch (e) {
    if (e instanceof BoxActivityAdminError) throw e
    console.error('[box-activity/del]', e)
    throw new BoxActivityAdminError('失败')
  }
}
