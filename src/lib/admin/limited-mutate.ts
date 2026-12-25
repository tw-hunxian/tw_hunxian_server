import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhGoods,
  mhLimited,
  mhLimitedAssociation,
  mhLimitedBox,
  mhLimitedPrize,
  mhOrder,
} from '@/db/schema'
import { fenToYuan, yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { delHotValue } from '@/lib/client/hot-value'
import {
  calcProfitFields,
  FROM_LIMITED_ID,
  getDelGoodsIds,
  IS_PAY_YES,
  IS_RELEASE_HIDE,
  IS_RELEASE_SHOW,
  LIMITED_NAME,
  LimitedAdminError,
  type LimitedWriteParams,
  type PrizeInput,
  prizeDataHandle,
  setSpecialPrizeData,
  STATUS_DELETE,
  updateLimitedPlayType,
} from '@/lib/admin/limited-shared'

export { LimitedAdminError }

// 对齐 LimitedService::computeProfit
export async function computeProfit(params: {
  price: number
  discounts_rate?: number
  global_data?: LimitedWriteParams['global_data']
  first_data?: LimitedWriteParams['first_data']
  pressure_data?: LimitedWriteParams['pressure_data']
  last_data?: LimitedWriteParams['last_data']
  prize_list: PrizeInput[]
}): Promise<{ total_cost: number, profit: number, profit_rate: number }> {
  let totalCost = 0

  if (params.first_data?.goods_id) {
    const [goodsData] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, params.first_data.goods_id)).limit(1)
    if (goodsData) totalCost += fenToYuan(goodsData.costPrice, null) // PHP fenToYuan 无 scale → 整数元
  }
  if (params.last_data?.goods_id) {
    const [goodsData] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, params.last_data.goods_id)).limit(1)
    if (goodsData) totalCost += fenToYuan(goodsData.costPrice, null)
  }
  if (params.pressure_data?.goods_id) {
    const [goodsData] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, params.pressure_data.goods_id)).limit(1)
    if (goodsData) totalCost += fenToYuan(goodsData.costPrice, null)
  }
  if (params.global_data?.length) {
    const goodsIds = params.global_data.map((v) => v.goods_id)
    const goodsList = await db.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
    const byId = new Map(goodsList.map((g) => [g.goodsId, g]))
    for (const val of params.global_data) {
      const g = byId.get(val.goods_id)
      if (g) {
        // 对齐 computeProfit：fenToYuan(cost_price * num) 无 scale
        totalCost += fenToYuan(Number(g.costPrice) * Number(val.num), null)
      }
    }
  }

  const prizeData = await prizeDataHandle(0, params.prize_list, getHongKongNow())
  totalCost += prizeData.totalCost
  const discountsRate = Number(params.discounts_rate ?? 0)
  const { profit, profitRate } = calcProfitFields(params.price, discountsRate, totalCost, prizeData.totalNum)
  return { total_cost: totalCost, profit, profit_rate: profitRate }
}

async function buildSpecialJson(
  params: LimitedWriteParams,
  mode: 'add' | 'edit',
): Promise<{
  globalData: string
  firstData: string
  lastData: string
  pressureData: string
  totalCost: number
  addGoodsIds: number[]
}> {
  let totalCost = 0
  let globalData = ''
  const addGoodsIds: number[] = []

  if (params.global_data?.length) {
    const goodsIds = params.global_data.map((v) => v.goods_id)
    const goodsList = await db.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
    const byId = new Map(goodsList.map((g) => [g.goodsId, g]))
    for (const g of goodsList) addGoodsIds.push(g.goodsId)

    const cloned = params.global_data.map((v) => ({ ...v, send_status: 0 }))
    for (const val of cloned) {
      const g = byId.get(val.goods_id)
      if (g) {
        if (mode === 'add') {
          // 对齐 addHandle：fenToYuan(cost) * num，无 scale → 整数元
          totalCost += fenToYuan(g.costPrice, null) * Number(val.num)
        } else {
          // 对齐 editHandle：fenToYuan(cost_price * num)（旧逻辑差异保留）
          totalCost += fenToYuan(Number(g.costPrice) * Number(val.num), null)
        }
      }
    }
    globalData = JSON.stringify(cloned)
  }

  let firstData = ''
  if (params.first_data?.goods_id) {
    addGoodsIds.push(params.first_data.goods_id)
    const [goodsData] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, params.first_data.goods_id)).limit(1)
    if (goodsData) totalCost += fenToYuan(goodsData.costPrice, null)
    firstData = JSON.stringify({ ...params.first_data, send_status: 0 })
  }

  let lastData = ''
  if (params.last_data?.goods_id) {
    addGoodsIds.push(params.last_data.goods_id)
    const [goodsData] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, params.last_data.goods_id)).limit(1)
    if (goodsData) totalCost += fenToYuan(goodsData.costPrice, null)
    lastData = JSON.stringify({ ...params.last_data, send_status: 0 })
  }

  let pressureData = ''
  if (params.pressure_data?.goods_id) {
    addGoodsIds.push(params.pressure_data.goods_id)
    const [goodsData] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, params.pressure_data.goods_id)).limit(1)
    if (goodsData) totalCost += fenToYuan(goodsData.costPrice, null)
    pressureData = JSON.stringify({ ...params.pressure_data, send_status: 0 })
  }

  return { globalData, firstData, lastData, pressureData, totalCost, addGoodsIds }
}

// 对齐 LimitedService::addHandle
export async function addLimited(params: LimitedWriteParams): Promise<void> {
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhLimited)
        .values({
          channel: params.channel,
          categoryId: params.category_id,
          name: params.name,
          coverPic: params.cover_pic,
          bigPic: params.big_pic,
          price: yuanToFen(params.price),
          vipLevel: params.vip_level,
          num: params.num,
          limitNum: Number(params.limit_num ?? 0),
          hotValue: Number(params.hot_value ?? 0),
          tagText: params.tag_text ?? '',
          tagColor: params.tag_color ?? '',
          tagBgColor: params.tag_bg_color ?? '',
          isRelease: IS_RELEASE_HIDE,
          weigh: params.weigh,
          newUser: params.new_user,
          recommend: params.recommend,
          discountsRate: Number(params.discounts_rate),
          createTime: now,
        })
        .returning({ limitedId: mhLimited.limitedId })

      if (!model) throw new Error('盒子保存失败')

      const special = await buildSpecialJson(params, 'add')
      const boxIds: number[] = []
      for (let i = 1; i <= params.num; i++) {
        const [box] = await tx
          .insert(mhLimitedBox)
          .values({
            limitedId: model.limitedId,
            boxNum: i,
            firstData: special.firstData || null,
            lastData: special.lastData || null,
            globalData: special.globalData || null,
            pressureData: special.pressureData || null,
            createTime: now,
          })
          .returning({ limitedBoxId: mhLimitedBox.limitedBoxId })
        if (box) boxIds.push(box.limitedBoxId)
      }

      const prizeData = await prizeDataHandle(model.limitedId, params.prize_list, now)
      const association: Array<{
        limitedId: number
        limitedBoxId: number
        limitedPrizeId: number
        num: number
        stock: number
      }> = []
      const addGoodsIds = [...special.addGoodsIds]

      for (const value of prizeData.prizeList) {
        const [prize] = await tx
          .insert(mhLimitedPrize)
          .values({
            limitedId: value.limited_id,
            goodsId: value.goods_id,
            level: value.level,
            probability: value.probability,
            num: value.num,
            createTime: value.create_time,
          })
          .returning({ limitedPrizeId: mhLimitedPrize.limitedPrizeId })
        if (!prize) throw new Error('赏品保存失败')
        addGoodsIds.push(value.goods_id)
        for (const boxId of boxIds) {
          association.push({
            limitedId: model.limitedId,
            limitedBoxId: boxId,
            limitedPrizeId: prize.limitedPrizeId,
            num: value.num,
            stock: value.num,
          })
        }
      }
      if (association.length) await tx.insert(mhLimitedAssociation).values(association)

      const totalCost = special.totalCost + prizeData.totalCost
      const { profit, profitRate } = calcProfitFields(
        params.price,
        Number(params.discounts_rate),
        totalCost,
        prizeData.totalNum,
      )
      await tx
        .update(mhLimited)
        .set({ totalCost, profit, profitRate })
        .where(eq(mhLimited.limitedId, model.limitedId))

      await updateLimitedPlayType(tx, { addGoodsIds, delGoodsIds: [] }, now)
    })
  } catch (e) {
    if (e instanceof LimitedAdminError) throw e
    console.error('[limited/add]', e)
    throw new LimitedAdminError('操作失败')
  }
}

// 对齐 LimitedService::editHandle + Controller 前置校验
export async function editLimited(limitedId: number, params: LimitedWriteParams): Promise<void> {
  const [limitedModel] = await db.select().from(mhLimited).where(eq(mhLimited.limitedId, limitedId)).limit(1)
  if (!limitedModel) throw new LimitedAdminError(`${LIMITED_NAME}未找到`)
  if (limitedModel.isRelease !== IS_RELEASE_HIDE) {
    throw new LimitedAdminError(`${LIMITED_NAME}未下架`)
  }

  const [payOrder] = await db
    .select({ orderId: mhOrder.orderId })
    .from(mhOrder)
    .where(and(
      eq(mhOrder.masterId, limitedId),
      eq(mhOrder.sourceId, FROM_LIMITED_ID),
      eq(mhOrder.isPay, IS_PAY_YES),
    ))
    .limit(1)
  if (payOrder) throw new LimitedAdminError(`${LIMITED_NAME}已被使用，无法编辑`)

  const delGoodsIds = await getDelGoodsIds(limitedId)
  const now = getHongKongNow()

  try {
    await db.transaction(async (tx) => {
      await tx.delete(mhLimitedBox).where(eq(mhLimitedBox.limitedId, limitedId))
      await tx.delete(mhLimitedPrize).where(eq(mhLimitedPrize.limitedId, limitedId))
      await tx.delete(mhLimitedAssociation).where(eq(mhLimitedAssociation.limitedId, limitedId))

      await tx
        .update(mhLimited)
        .set({
          channel: params.channel,
          categoryId: params.category_id,
          name: params.name,
          coverPic: params.cover_pic,
          bigPic: params.big_pic,
          price: yuanToFen(params.price),
          vipLevel: params.vip_level,
          num: params.num,
          limitNum: Number(params.limit_num ?? 0),
          hotValue: Number(params.hot_value ?? 0),
          tagText: params.tag_text ?? '',
          tagColor: params.tag_color ?? '',
          tagBgColor: params.tag_bg_color ?? '',
          isRelease: IS_RELEASE_HIDE,
          weigh: params.weigh,
          newUser: params.new_user,
          recommend: params.recommend,
          discountsRate: Number(params.discounts_rate),
          updateTime: now,
        })
        .where(eq(mhLimited.limitedId, limitedId))

      const special = await buildSpecialJson(params, 'edit')
      const boxIds: number[] = []
      for (let i = 1; i <= params.num; i++) {
        const [box] = await tx
          .insert(mhLimitedBox)
          .values({
            limitedId,
            boxNum: i,
            firstData: special.firstData || null,
            lastData: special.lastData || null,
            globalData: special.globalData || null,
            pressureData: special.pressureData || null,
            createTime: now,
          })
          .returning({ limitedBoxId: mhLimitedBox.limitedBoxId })
        if (box) boxIds.push(box.limitedBoxId)
      }

      const prizeData = await prizeDataHandle(limitedId, params.prize_list, now)
      const association: Array<{
        limitedId: number
        limitedBoxId: number
        limitedPrizeId: number
        num: number
        stock: number
      }> = []
      const addGoodsIds = [...special.addGoodsIds]

      for (const value of prizeData.prizeList) {
        const [prize] = await tx
          .insert(mhLimitedPrize)
          .values({
            limitedId: value.limited_id,
            goodsId: value.goods_id,
            level: value.level,
            probability: value.probability,
            num: value.num,
            createTime: value.create_time,
          })
          .returning({ limitedPrizeId: mhLimitedPrize.limitedPrizeId })
        if (!prize) throw new Error('赏品保存失败')
        addGoodsIds.push(value.goods_id)
        for (const boxId of boxIds) {
          association.push({
            limitedId,
            limitedBoxId: boxId,
            limitedPrizeId: prize.limitedPrizeId,
            num: value.num,
            stock: value.num,
          })
        }
      }
      if (association.length) await tx.insert(mhLimitedAssociation).values(association)

      const totalCost = special.totalCost + prizeData.totalCost
      const { profit, profitRate } = calcProfitFields(
        params.price,
        Number(params.discounts_rate),
        totalCost,
        prizeData.totalNum,
      )
      await tx
        .update(mhLimited)
        .set({ totalCost, profit, profitRate })
        .where(eq(mhLimited.limitedId, limitedId))

      await updateLimitedPlayType(tx, { addGoodsIds, delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof LimitedAdminError) throw e
    console.error('[limited/edit]', e)
    throw new LimitedAdminError('操作失败')
  }
}

// 对齐 LimitedController::baseEdit
export async function baseEditLimited(input: {
  limited_id: number
  channel: number
  category_id: number
  name: string
  cover_pic: string
  big_pic: string
  vip_level: number
  limit_num?: number
  hot_value?: number
  tag_text?: string
  tag_color?: string
  tag_bg_color?: string
  new_user: number
  recommend: number
  weigh: number
}): Promise<void> {
  const [limitedModel] = await db.select().from(mhLimited).where(eq(mhLimited.limitedId, input.limited_id)).limit(1)
  if (!limitedModel) throw new LimitedAdminError(`${LIMITED_NAME}未找到`)

  const now = getHongKongNow()
  await db
    .update(mhLimited)
    .set({
      channel: input.channel,
      categoryId: input.category_id,
      name: input.name,
      coverPic: input.cover_pic,
      bigPic: input.big_pic,
      vipLevel: input.vip_level,
      limitNum: Number(input.limit_num ?? 0),
      hotValue: Number(input.hot_value ?? 0),
      tagText: input.tag_text ?? '',
      tagColor: input.tag_color ?? '',
      tagBgColor: input.tag_bg_color ?? '',
      weigh: input.weigh,
      newUser: input.new_user,
      recommend: input.recommend,
      updateTime: now,
    })
    .where(eq(mhLimited.limitedId, input.limited_id))
}

// 对齐 LimitedController::del
export async function delLimited(limitedId: number): Promise<void> {
  const [limitedModel] = await db.select().from(mhLimited).where(eq(mhLimited.limitedId, limitedId)).limit(1)
  if (!limitedModel) throw new LimitedAdminError(`${LIMITED_NAME}未找到`)
  if (limitedModel.isRelease === IS_RELEASE_SHOW) {
    throw new LimitedAdminError(`${LIMITED_NAME}未下架`)
  }

  const now = getHongKongNow()
  const delGoodsIds = await getDelGoodsIds(limitedId)

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhLimited)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhLimited.limitedId, limitedId))

      await tx.delete(mhLimitedBox).where(eq(mhLimitedBox.limitedId, limitedId))
      await tx.delete(mhLimitedPrize).where(eq(mhLimitedPrize.limitedId, limitedId))
      await tx.delete(mhLimitedAssociation).where(eq(mhLimitedAssociation.limitedId, limitedId))

      await updateLimitedPlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof LimitedAdminError) throw e
    console.error('[limited/del]', e)
    throw new LimitedAdminError(e instanceof Error ? e.message : '删除失败')
  }
}

// 对齐 LimitedController::release
export async function releaseLimited(limitedId: number): Promise<void> {
  const [limitedModel] = await db.select().from(mhLimited).where(eq(mhLimited.limitedId, limitedId)).limit(1)
  if (!limitedModel) throw new LimitedAdminError(`${LIMITED_NAME}未找到`)

  const nextRelease = Math.abs(limitedModel.isRelease - 1)
  const now = getHongKongNow()
  await db
    .update(mhLimited)
    .set({ isRelease: nextRelease, updateTime: now })
    .where(eq(mhLimited.limitedId, limitedId))

  if (nextRelease === IS_RELEASE_HIDE) {
    await delHotValue('limited', limitedId)
  }
}

// 对齐 LimitedService::incrBoxHandle
export async function incrBox(limitedId: number, num: number): Promise<void> {
  const [limitedModel] = await db.select().from(mhLimited).where(eq(mhLimited.limitedId, limitedId)).limit(1)
  if (!limitedModel) throw new LimitedAdminError(`${LIMITED_NAME}未找到`)

  try {
    await db.transaction(async (tx) => {
      const [box] = await tx
        .select()
        .from(mhLimitedBox)
        .where(eq(mhLimitedBox.limitedId, limitedId))
        .orderBy(desc(mhLimitedBox.boxNum))
        .limit(1)
      if (!box || box.boxNum <= 0) throw new LimitedAdminError('盒子未找到')

      const now = getHongKongNow()
      const boxIds: number[] = []
      const startI = box.boxNum + 1
      const endI = box.boxNum + num
      for (let i = startI; i <= endI; i++) {
        const [row] = await tx
          .insert(mhLimitedBox)
          .values({
            limitedId,
            globalData: setSpecialPrizeData(box.globalData, true) || null,
            firstData: setSpecialPrizeData(box.firstData) || null,
            lastData: setSpecialPrizeData(box.lastData) || null,
            pressureData: setSpecialPrizeData(box.pressureData) || null,
            boxNum: i,
            createTime: now,
          })
          .returning({ limitedBoxId: mhLimitedBox.limitedBoxId })
        if (row) boxIds.push(row.limitedBoxId)
      }

      const prizeData = await tx.select().from(mhLimitedPrize).where(eq(mhLimitedPrize.limitedId, limitedId))
      const association: Array<{
        limitedId: number
        limitedBoxId: number
        limitedPrizeId: number
        num: number
        stock: number
      }> = []
      for (const value of prizeData) {
        for (const boxId of boxIds) {
          association.push({
            limitedId,
            limitedBoxId: boxId,
            limitedPrizeId: value.limitedPrizeId,
            num: value.num,
            stock: value.num,
          })
        }
      }
      if (association.length) await tx.insert(mhLimitedAssociation).values(association)

      await tx
        .update(mhLimited)
        .set({ num: limitedModel.num + num })
        .where(eq(mhLimited.limitedId, limitedId))
    })
  } catch (e) {
    if (e instanceof LimitedAdminError) throw e
    console.error('[limited/incrBox]', e)
    throw new LimitedAdminError('操作失败')
  }
}

// 对齐 LimitedService::boxCopy（不更新 play_type，与旧逻辑一致）
export async function copyLimited(limitedId: number): Promise<void> {
  const [limitedModel] = await db.select().from(mhLimited).where(eq(mhLimited.limitedId, limitedId)).limit(1)
  if (!limitedModel) throw new LimitedAdminError(`${LIMITED_NAME}未找到`)

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhLimited)
        .values({
          name: limitedModel.name,
          channel: limitedModel.channel,
          categoryId: limitedModel.categoryId,
          coverPic: limitedModel.coverPic,
          bigPic: limitedModel.bigPic,
          price: limitedModel.price,
          vipLevel: limitedModel.vipLevel,
          num: 1,
          limitNum: limitedModel.limitNum,
          totalCost: limitedModel.totalCost,
          hotValue: limitedModel.hotValue,
          profit: limitedModel.profit,
          profitRate: limitedModel.profitRate,
          isRelease: IS_RELEASE_HIDE,
          sales: 0,
          newUser: limitedModel.newUser,
          recommend: limitedModel.recommend,
          weigh: limitedModel.weigh,
          discountsRate: limitedModel.discountsRate,
          createTime: now,
        })
        .returning({ limitedId: mhLimited.limitedId })
      if (!model) throw new Error('盒子保存失败')

      const boxList = await tx
        .select()
        .from(mhLimitedBox)
        .where(eq(mhLimitedBox.limitedId, limitedId))
        .orderBy(asc(mhLimitedBox.boxNum))
        .limit(1)

      const boxIds: number[] = []
      for (const v of boxList) {
        const [row] = await tx
          .insert(mhLimitedBox)
          .values({
            limitedId: model.limitedId,
            globalData: setSpecialPrizeData(v.globalData, true) || null,
            firstData: setSpecialPrizeData(v.firstData) || null,
            lastData: setSpecialPrizeData(v.lastData) || null,
            pressureData: setSpecialPrizeData(v.pressureData) || null,
            boxNum: v.boxNum,
            createTime: now,
          })
          .returning({ limitedBoxId: mhLimitedBox.limitedBoxId })
        if (row) boxIds.push(row.limitedBoxId)
      }

      const prizeData = await tx.select().from(mhLimitedPrize).where(eq(mhLimitedPrize.limitedId, limitedId))
      const association: Array<{
        limitedId: number
        limitedBoxId: number
        limitedPrizeId: number
        num: number
        stock: number
      }> = []
      for (const value of prizeData) {
        const [prize] = await tx
          .insert(mhLimitedPrize)
          .values({
            limitedId: model.limitedId,
            goodsId: value.goodsId,
            level: value.level,
            probability: value.probability,
            num: value.num,
            createTime: now,
          })
          .returning({ limitedPrizeId: mhLimitedPrize.limitedPrizeId })
        if (!prize) continue
        for (const boxId of boxIds) {
          association.push({
            limitedId: model.limitedId,
            limitedBoxId: boxId,
            limitedPrizeId: prize.limitedPrizeId,
            num: value.num,
            stock: value.num,
          })
        }
      }
      if (association.length) await tx.insert(mhLimitedAssociation).values(association)
    })
  } catch (e) {
    if (e instanceof LimitedAdminError) throw e
    console.error('[limited/copy]', e)
    throw new LimitedAdminError('操作失败')
  }
}
