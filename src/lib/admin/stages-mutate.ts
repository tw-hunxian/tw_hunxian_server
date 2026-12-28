import { and, eq, inArray, notInArray } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhGoods,
  mhStages,
  mhStagesBarrier,
  mhStagesBarrierPrize,
} from '@/db/schema'
import { fenToYuan, percentageToInt, yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { delHotValue } from '@/lib/client/hot-value'
import {
  type BarrierInput,
  IS_RELEASE_HIDE,
  IS_RELEASE_SHOW,
  STAGES_NAME,
  StagesAdminError,
  type StagesWriteParams,
  STATUS_DELETE,
  STATUS_NORMAL,
  updateStagesPlayType,
  validateProbability,
} from '@/lib/admin/stages-shared'

export { StagesAdminError }

// 对齐 StagesService::computeProfit（fenToYuan 默认 scale=null）
export async function computeProfit(params: {
  price: number
  barrier_list: BarrierInput[]
}): Promise<{ single_cost: number, profit: number, profit_rate: number }> {
  let tem = 1
  let singleCost = 0
  let passProbability = 0

  for (const barrierVal of params.barrier_list) {
    const goodsIds = barrierVal.prize_list.map((p) => p.goods_id)
    const goodsList = goodsIds.length
      ? await db.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
      : []
    const goodsListById = new Map(goodsList.map((g) => [g.goodsId, g]))

    tem = passProbability > 0 ? tem * passProbability / 100 : 1
    passProbability = 0
    for (const prize of barrierVal.prize_list) {
      if (prize.is_pass === 1) {
        passProbability += prize.probability
      }
      const g = goodsListById.get(prize.goods_id)
      if (g) {
        const costYuan = fenToYuan(g.costPrice, null)
        if (barrierVal.barrier_num > 1) {
          singleCost += costYuan * tem * prize.probability / 100
        } else {
          singleCost += costYuan * prize.probability / 100
        }
      }
    }
  }

  const profit = Math.round((params.price - singleCost) * 100) / 100
  return {
    single_cost: Math.round(singleCost * 100) / 100,
    profit,
    profit_rate: Math.round((profit / params.price * 100) * 100) / 100,
  }
}

// 对齐 StagesService::addHandle
export async function addStages(params: StagesWriteParams): Promise<void> {
  validateProbability(params.barrier_list)
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhStages)
        .values({
          channel: params.channel,
          categoryId: params.category_id,
          name: params.name,
          coverPic: params.cover_pic,
          price: yuanToFen(params.price),
          vipLevel: params.vip_level,
          hotValue: Number(params.hot_value ?? 0),
          tagText: params.tag_text ?? '',
          tagColor: params.tag_color ?? '',
          tagBgColor: params.tag_bg_color ?? '',
          isRelease: IS_RELEASE_HIDE,
          weigh: params.weigh,
          newUser: params.new_user,
          recommend: params.recommend,
          // 库列 NOT NULL，先占 0，关卡算完后再 update
          singleCost: 0,
          profit: 0,
          profitRate: 0,
          createTime: now,
        })
        .returning({ stagesId: mhStages.stagesId })

      if (!model) throw new Error('闯关保存失败')

      let tem = 1
      let singleCost = 0
      let passProbability = 0
      const addGoodsIds: number[] = []

      for (const barrierVal of params.barrier_list) {
        const [barrier] = await tx
          .insert(mhStagesBarrier)
          .values({
            stagesId: model.stagesId,
            barrierNum: barrierVal.barrier_num,
            status: STATUS_NORMAL,
            createTime: now,
          })
          .returning({ stagesBarrierId: mhStagesBarrier.stagesBarrierId })
        if (!barrier) throw new Error('关卡保存失败')

        const goodsIds = barrierVal.prize_list.map((p) => p.goods_id)
        const goodsList = goodsIds.length
          ? await tx.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
          : []
        const goodsListById = new Map(goodsList.map((g) => [g.goodsId, g]))
        addGoodsIds.push(...goodsIds)

        tem = passProbability > 0 ? tem * passProbability / 100 : 1
        passProbability = 0
        const prizeRows = []
        for (const prize of barrierVal.prize_list) {
          prizeRows.push({
            stagesId: model.stagesId,
            stagesBarrierId: barrier.stagesBarrierId,
            goodsId: prize.goods_id,
            level: prize.level,
            probability: percentageToInt(prize.probability),
            isPass: prize.is_pass,
            status: STATUS_NORMAL,
            createTime: now,
          })
          if (prize.is_pass === 1) {
            passProbability += prize.probability
          }
          const g = goodsListById.get(prize.goods_id)
          if (g) {
            const costYuan = fenToYuan(g.costPrice, null)
            if (barrierVal.barrier_num > 1) {
              singleCost += costYuan * tem * prize.probability / 100
            } else {
              singleCost += costYuan * prize.probability / 100
            }
          }
        }
        if (prizeRows.length) {
          await tx.insert(mhStagesBarrierPrize).values(prizeRows)
        }
      }

      const roundedCost = Math.round(singleCost * 100) / 100
      const profit = Math.round((params.price - roundedCost) * 100) / 100
      const profitRate = Math.round((profit / params.price * 100) * 100) / 100
      await tx
        .update(mhStages)
        .set({ singleCost: roundedCost, profit, profitRate })
        .where(eq(mhStages.stagesId, model.stagesId))

      await updateStagesPlayType(tx, { addGoodsIds, delGoodsIds: [] }, now)
    })
  } catch (e) {
    if (e instanceof StagesAdminError) throw e
    console.error('[stages/add]', e)
    throw new StagesAdminError('操作失败')
  }
}

// 对齐 StagesController::edit + StagesService::editHandle
// Controller edit 未清 tickets；editHandle 也不清，仅软删赏品并按 barrier_num upsert 关卡
export async function editStages(stagesId: number, params: StagesWriteParams): Promise<void> {
  const [stagesModel] = await db.select().from(mhStages).where(eq(mhStages.stagesId, stagesId)).limit(1)
  if (!stagesModel) throw new StagesAdminError(`${STAGES_NAME}未找到`)
  if (stagesModel.isRelease !== IS_RELEASE_HIDE) {
    throw new StagesAdminError(`${STAGES_NAME}未下架`)
  }

  validateProbability(params.barrier_list)
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const delPrizeRows = await tx
        .select({ goodsId: mhStagesBarrierPrize.goodsId })
        .from(mhStagesBarrierPrize)
        .where(and(
          eq(mhStagesBarrierPrize.stagesId, stagesId),
          eq(mhStagesBarrierPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = delPrizeRows.map((r) => r.goodsId)

      await tx
        .update(mhStagesBarrierPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhStagesBarrierPrize.stagesId, stagesId))

      await tx
        .update(mhStages)
        .set({
          channel: params.channel,
          categoryId: params.category_id,
          name: params.name,
          coverPic: params.cover_pic,
          price: yuanToFen(params.price),
          vipLevel: params.vip_level,
          hotValue: Number(params.hot_value ?? 0),
          tagText: params.tag_text ?? '',
          tagColor: params.tag_color ?? '',
          tagBgColor: params.tag_bg_color ?? '',
          isRelease: IS_RELEASE_HIDE,
          weigh: params.weigh,
          newUser: params.new_user,
          recommend: params.recommend,
          updateTime: now,
        })
        .where(eq(mhStages.stagesId, stagesId))

      const barrierIds: number[] = []
      let tem = 1
      let singleCost = 0
      let passProbability = 0
      const addGoodsIds: number[] = []

      for (const barrierVal of params.barrier_list) {
        const [existing] = await tx
          .select({ stagesBarrierId: mhStagesBarrier.stagesBarrierId })
          .from(mhStagesBarrier)
          .where(and(
            eq(mhStagesBarrier.stagesId, stagesId),
            eq(mhStagesBarrier.barrierNum, barrierVal.barrier_num),
            eq(mhStagesBarrier.status, STATUS_NORMAL),
          ))
          .limit(1)

        let barrierId = existing?.stagesBarrierId
        if (!barrierId) {
          const [created] = await tx
            .insert(mhStagesBarrier)
            .values({
              stagesId,
              barrierNum: barrierVal.barrier_num,
              status: STATUS_NORMAL,
              createTime: now,
            })
            .returning({ stagesBarrierId: mhStagesBarrier.stagesBarrierId })
          if (!created) throw new Error('关卡保存失败')
          barrierId = created.stagesBarrierId
        }
        barrierIds.push(barrierId)

        const goodsIds = barrierVal.prize_list.map((p) => p.goods_id)
        const goodsList = goodsIds.length
          ? await tx.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
          : []
        const goodsListById = new Map(goodsList.map((g) => [g.goodsId, g]))
        addGoodsIds.push(...goodsIds)

        tem = passProbability > 0 ? tem * passProbability / 100 : 1
        passProbability = 0
        const prizeRows = []
        for (const prize of barrierVal.prize_list) {
          prizeRows.push({
            stagesId,
            stagesBarrierId: barrierId,
            goodsId: prize.goods_id,
            level: prize.level,
            probability: percentageToInt(prize.probability),
            isPass: prize.is_pass,
            status: STATUS_NORMAL,
            createTime: now,
          })
          if (prize.is_pass === 1) {
            passProbability += prize.probability
          }
          const g = goodsListById.get(prize.goods_id)
          if (g) {
            const costYuan = fenToYuan(g.costPrice, null)
            if (barrierVal.barrier_num > 1) {
              singleCost += costYuan * tem * prize.probability / 100
            } else {
              singleCost += costYuan * prize.probability / 100
            }
          }
        }
        if (prizeRows.length) {
          await tx.insert(mhStagesBarrierPrize).values(prizeRows)
        }
      }

      // 软删本次未保留的关卡
      if (barrierIds.length) {
        await tx
          .update(mhStagesBarrier)
          .set({ status: STATUS_DELETE, updateTime: now })
          .where(and(
            eq(mhStagesBarrier.stagesId, stagesId),
            notInArray(mhStagesBarrier.stagesBarrierId, barrierIds),
          ))
      } else {
        await tx
          .update(mhStagesBarrier)
          .set({ status: STATUS_DELETE, updateTime: now })
          .where(eq(mhStagesBarrier.stagesId, stagesId))
      }

      const roundedCost = Math.round(singleCost * 100) / 100
      const profit = Math.round((params.price - roundedCost) * 100) / 100
      const profitRate = Math.round((profit / params.price * 100) * 100) / 100
      await tx
        .update(mhStages)
        .set({ singleCost: roundedCost, profit, profitRate })
        .where(eq(mhStages.stagesId, stagesId))

      await updateStagesPlayType(tx, { addGoodsIds, delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof StagesAdminError) throw e
    console.error('[stages/edit]', e)
    throw new StagesAdminError('操作失败')
  }
}

// 对齐 StagesService::baseEditHandle（利润用库内 price 分转元；profit_rate 除以 params.price，保留 PHP 行为）
export async function baseEditStages(params: StagesWriteParams & { stages_id: number }): Promise<void> {
  const stagesId = params.stages_id
  const [stagesModel] = await db.select().from(mhStages).where(eq(mhStages.stagesId, stagesId)).limit(1)
  if (!stagesModel) throw new StagesAdminError(`${STAGES_NAME}未找到`)
  if (stagesModel.isRelease !== IS_RELEASE_HIDE) {
    throw new StagesAdminError(`${STAGES_NAME}未下架`)
  }

  const rbarrierPrizeIds = validateProbability(params.barrier_list, true)
  const dRows = await db
    .select({ id: mhStagesBarrierPrize.stagesBarrierPrizeId })
    .from(mhStagesBarrierPrize)
    .where(and(
      eq(mhStagesBarrierPrize.stagesId, stagesId),
      eq(mhStagesBarrierPrize.status, STATUS_NORMAL),
    ))
  const dbarrierPrizeIds = dRows.map((r) => r.id)
  const rSet = new Set(rbarrierPrizeIds)
  const dSet = new Set(dbarrierPrizeIds)
  const hasExtra = rbarrierPrizeIds.some((id) => !dSet.has(id))
  const hasMissing = dbarrierPrizeIds.some((id) => !rSet.has(id))
  if (hasExtra || hasMissing) {
    throw new StagesAdminError('闯关赏品数据不一致')
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhStages)
        .set({
          channel: params.channel,
          categoryId: params.category_id,
          name: params.name,
          coverPic: params.cover_pic,
          vipLevel: params.vip_level,
          hotValue: Number(params.hot_value ?? 0),
          tagText: params.tag_text ?? '',
          tagColor: params.tag_color ?? '',
          tagBgColor: params.tag_bg_color ?? '',
          weigh: params.weigh,
          newUser: params.new_user,
          recommend: params.recommend,
          updateTime: now,
        })
        .where(eq(mhStages.stagesId, stagesId))

      let tem = 1
      let singleCost = 0
      let passProbability = 0

      for (const barrierVal of params.barrier_list) {
        const goodsIds = barrierVal.prize_list.map((p) => p.goods_id)
        const goodsList = goodsIds.length
          ? await tx.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
          : []
        const goodsListById = new Map(goodsList.map((g) => [g.goodsId, g]))

        tem = passProbability > 0 ? tem * passProbability / 100 : 1
        passProbability = 0
        for (const prize of barrierVal.prize_list) {
          const prizeId = prize.stages_barrier_prize_id
          if (prizeId == null) throw new StagesAdminError('赏品未找到')

          const [barrierPrizeModel] = await tx
            .select()
            .from(mhStagesBarrierPrize)
            .where(and(
              eq(mhStagesBarrierPrize.stagesBarrierPrizeId, prizeId),
              eq(mhStagesBarrierPrize.stagesId, stagesId),
              eq(mhStagesBarrierPrize.goodsId, prize.goods_id),
              eq(mhStagesBarrierPrize.level, prize.level),
              eq(mhStagesBarrierPrize.isPass, prize.is_pass),
              eq(mhStagesBarrierPrize.status, STATUS_NORMAL),
            ))
            .limit(1)
          if (!barrierPrizeModel) throw new StagesAdminError('赏品未找到')

          await tx
            .update(mhStagesBarrierPrize)
            .set({
              probability: percentageToInt(prize.probability),
              updateTime: now,
            })
            .where(eq(mhStagesBarrierPrize.stagesBarrierPrizeId, prizeId))

          if (prize.is_pass === 1) {
            passProbability += prize.probability
          }

          const g = goodsListById.get(prize.goods_id)
          if (g) {
            const costYuan = fenToYuan(g.costPrice, null)
            if (barrierVal.barrier_num > 1) {
              singleCost += costYuan * tem * prize.probability / 100
            } else {
              singleCost += costYuan * prize.probability / 100
            }
          } else {
            throw new StagesAdminError('商品未找到')
          }
        }
      }

      const roundedCost = Math.round(singleCost * 100) / 100
      // PHP: profit 用库内 price；profit_rate 除以 params.price（可能与库价不一致）
      const profit = Math.round((fenToYuan(stagesModel.price, null) - roundedCost) * 100) / 100
      const profitRate = Math.round((profit / params.price * 100) * 100) / 100
      await tx
        .update(mhStages)
        .set({ singleCost: roundedCost, profit, profitRate })
        .where(eq(mhStages.stagesId, stagesId))
    })
  } catch (e) {
    if (e instanceof StagesAdminError) throw e
    console.error('[stages/baseEdit]', e)
    throw new StagesAdminError('操作失败')
  }
}

// 对齐 StagesController::del
export async function delStages(stagesId: number): Promise<void> {
  const [stagesModel] = await db.select().from(mhStages).where(eq(mhStages.stagesId, stagesId)).limit(1)
  if (!stagesModel) throw new StagesAdminError(`${STAGES_NAME}未找到`)
  if (stagesModel.isRelease === IS_RELEASE_SHOW) {
    throw new StagesAdminError(`${STAGES_NAME}未下架`)
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhStages)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhStages.stagesId, stagesId))

      const prizeRows = await tx
        .select({ goodsId: mhStagesBarrierPrize.goodsId })
        .from(mhStagesBarrierPrize)
        .where(and(
          eq(mhStagesBarrierPrize.stagesId, stagesId),
          eq(mhStagesBarrierPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = prizeRows.map((r) => r.goodsId)

      await tx
        .update(mhStagesBarrierPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhStagesBarrierPrize.stagesId, stagesId))

      await updateStagesPlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof StagesAdminError) throw e
    console.error('[stages/del]', e)
    throw new StagesAdminError(e instanceof Error ? e.message : '删除失败')
  }
}

// 对齐 StagesController::release
export async function releaseStages(stagesId: number): Promise<void> {
  const [stagesModel] = await db.select().from(mhStages).where(eq(mhStages.stagesId, stagesId)).limit(1)
  if (!stagesModel) throw new StagesAdminError(`${STAGES_NAME}未找到`)

  const nextRelease = Math.abs(stagesModel.isRelease - 1)
  const now = getHongKongNow()
  await db
    .update(mhStages)
    .set({ isRelease: nextRelease, updateTime: now })
    .where(eq(mhStages.stagesId, stagesId))

  if (nextRelease === IS_RELEASE_HIDE) {
    await delHotValue('stages', stagesId)
  }
}
