import { and, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCasing,
  mhCasingBox,
  mhCasingBoxPrize,
  mhCasingPrize,
  mhGoods,
} from '@/db/schema'
import { fenToYuan, percentageToInt, yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { delHotValue } from '@/lib/client/hot-value'
import {
  ACTION_STATUS_UNBOX,
  ATTR_TYPE_BOX,
  ATTR_TYPE_GOODS,
  calcCasingProfitFields,
  CASING_NAME,
  CasingAdminError,
  type CasingWriteParams,
  IS_RELEASE_HIDE,
  IS_RELEASE_SHOW,
  type PrizeInput,
  SOURCE_CASING,
  STATUS_DELETE,
  STATUS_NORMAL,
  updateCasingPlayType,
  validateProbability,
} from '@/lib/admin/casing-shared'

export { CasingAdminError }

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// 对齐 PrizeBagModel::getUnopenedBoxCount（custom_data 为 text JSON）
async function getUnopenedBoxCount(casingId: number): Promise<number> {
  const res = await db.execute(sql`
    SELECT COUNT(*)::int AS cnt
    FROM mh_prize_bag
    WHERE action_status = ${ACTION_STATUS_UNBOX}
      AND source_id = ${SOURCE_CASING}
      AND custom_data IS NOT NULL
      AND custom_data <> ''
      AND (custom_data::jsonb->>'casing_id')::bigint = ${casingId}
  `)
  return Number((res.rows[0] as { cnt?: unknown })?.cnt ?? 0)
}

// 对齐 CasingService::computeProfit（fenToYuan 默认 scale=null）
export async function computeProfit(params: {
  price: number
  discounts_rate?: number
  prize_list: PrizeInput[]
}): Promise<{ single_cost: number, profit: number, profit_rate: number }> {
  let singleCost = 0
  for (const value of params.prize_list) {
    if (value.attr_type === ATTR_TYPE_GOODS) {
      const [g] = await db
        .select({ costPrice: mhGoods.costPrice })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, value.goods_id))
        .limit(1)
      if (g?.costPrice) {
        singleCost += fenToYuan(g.costPrice, null) * value.probability / 100
      }
    } else {
      for (const item of value.goods_list) {
        const [g] = await db
          .select({ costPrice: mhGoods.costPrice })
          .from(mhGoods)
          .where(eq(mhGoods.goodsId, item.goods_id))
          .limit(1)
        if (g?.costPrice) {
          singleCost += fenToYuan(g.costPrice, null) * (value.probability * item.probability / 100) / 100
        }
      }
    }
  }

  const { singleCost: cost, profit, profitRate } = calcCasingProfitFields(
    params.price,
    Number(params.discounts_rate ?? 0),
    singleCost,
  )
  return { single_cost: cost, profit, profit_rate: profitRate }
}

// 对齐 CasingService::prizeDataHandle
async function prizeDataHandle(
  tx: Tx,
  casingId: number,
  prizeList: PrizeInput[],
  nowDate: Date,
): Promise<{ data: Array<{
  casingId: number
  attrType: number
  attrValue: number
  level: number
  probability: number
  status: number
  createTime: Date
}>, singleCost: number, addGoodsIds: number[] }> {
  if (!prizeList.length) {
    throw new CasingAdminError('赏品数据不存在')
  }

  let singleCost = 0
  const data: Array<{
    casingId: number
    attrType: number
    attrValue: number
    level: number
    probability: number
    status: number
    createTime: Date
  }> = []
  const addGoodsIds: number[] = []

  for (const value of prizeList) {
    if (value.attr_type === ATTR_TYPE_GOODS) {
      const [g] = await tx
        .select({ costPrice: mhGoods.costPrice })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, value.goods_id))
        .limit(1)
      if (g?.costPrice) {
        singleCost += fenToYuan(g.costPrice, null) * value.probability / 100
      }
      data.push({
        casingId,
        attrType: ATTR_TYPE_GOODS,
        attrValue: value.goods_id,
        level: value.level,
        probability: percentageToInt(value.probability),
        status: STATUS_NORMAL,
        createTime: nowDate,
      })
      addGoodsIds.push(value.goods_id)
    } else {
      const [box] = await tx
        .insert(mhCasingBox)
        .values({
          casingId,
          name: value.name,
          coverPic: value.cover_pic,
          status: STATUS_NORMAL,
          createTime: nowDate,
        })
        .returning({ casingBoxId: mhCasingBox.casingBoxId })
      if (!box) throw new Error('小箱子保存失败')

      const boxPrizeRows = []
      for (const item of value.goods_list) {
        const [g] = await tx
          .select({ costPrice: mhGoods.costPrice })
          .from(mhGoods)
          .where(eq(mhGoods.goodsId, item.goods_id))
          .limit(1)
        if (g?.costPrice) {
          singleCost += fenToYuan(g.costPrice, null) * (value.probability * item.probability / 100) / 100
        }
        boxPrizeRows.push({
          casingId,
          casingBoxId: box.casingBoxId,
          goodsId: item.goods_id,
          level: item.level,
          probability: percentageToInt(item.probability),
          status: STATUS_NORMAL,
          createTime: nowDate,
        })
        addGoodsIds.push(item.goods_id)
      }
      if (boxPrizeRows.length) {
        await tx.insert(mhCasingBoxPrize).values(boxPrizeRows)
      }

      data.push({
        casingId,
        attrType: ATTR_TYPE_BOX,
        attrValue: box.casingBoxId,
        level: value.level,
        probability: percentageToInt(value.probability),
        status: STATUS_NORMAL,
        createTime: nowDate,
      })
    }
  }

  return { data, singleCost, addGoodsIds }
}

// 对齐 CasingService::addHandle
export async function addCasing(params: CasingWriteParams): Promise<void> {
  validateProbability(params.prize_list)
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhCasing)
        .values({
          channel: params.channel,
          categoryId: params.category_id,
          name: params.name,
          coverPic: params.cover_pic,
          bigPic: params.big_pic,
          price: yuanToFen(params.price),
          vipLevel: params.vip_level,
          discountsRate: Number(params.discounts_rate),
          hotValue: Number(params.hot_value ?? 0),
          tagText: params.tag_text ?? '',
          tagColor: params.tag_color ?? '',
          tagBgColor: params.tag_bg_color ?? '',
          isRelease: IS_RELEASE_HIDE,
          weigh: params.weigh,
          newUser: params.new_user,
          recommend: params.recommend,
          singleCost: 0,
          profit: 0,
          profitRate: 0,
          createTime: now,
        })
        .returning({ casingId: mhCasing.casingId })

      if (!model) throw new Error('盒子保存失败')

      const prizeData = await prizeDataHandle(tx, model.casingId, params.prize_list, now)
      if (prizeData.data.length) {
        await tx.insert(mhCasingPrize).values(prizeData.data)
      }

      const { singleCost, profit, profitRate } = calcCasingProfitFields(
        params.price,
        Number(params.discounts_rate),
        prizeData.singleCost,
      )
      await tx
        .update(mhCasing)
        .set({ singleCost, profit, profitRate })
        .where(eq(mhCasing.casingId, model.casingId))

      await updateCasingPlayType(tx, { addGoodsIds: prizeData.addGoodsIds, delGoodsIds: [] }, now)
    })
  } catch (e) {
    if (e instanceof CasingAdminError) throw e
    console.error('[casing/add]', e)
    throw new CasingAdminError('操作失败')
  }
}

// 对齐 CasingController::edit + CasingService::editHandle
export async function editCasing(casingId: number, params: CasingWriteParams): Promise<void> {
  const [casingModel] = await db.select().from(mhCasing).where(eq(mhCasing.casingId, casingId)).limit(1)
  if (!casingModel) throw new CasingAdminError(`${CASING_NAME}未找到`)
  if (casingModel.isRelease !== IS_RELEASE_HIDE) {
    throw new CasingAdminError(`${CASING_NAME}未下架`)
  }

  const unopened = await getUnopenedBoxCount(casingId)
  if (unopened > 0) {
    throw new CasingAdminError('赏袋包含未开启箱子')
  }

  validateProbability(params.prize_list)
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const prizeRows = await tx
        .select({ attrValue: mhCasingPrize.attrValue })
        .from(mhCasingPrize)
        .where(and(
          eq(mhCasingPrize.casingId, casingId),
          eq(mhCasingPrize.attrType, ATTR_TYPE_GOODS),
          eq(mhCasingPrize.status, STATUS_NORMAL),
        ))
      const boxPrizeRows = await tx
        .select({ goodsId: mhCasingBoxPrize.goodsId })
        .from(mhCasingBoxPrize)
        .where(and(
          eq(mhCasingBoxPrize.casingId, casingId),
          eq(mhCasingBoxPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = [
        ...prizeRows.map((r) => r.attrValue),
        ...boxPrizeRows.map((r) => r.goodsId),
      ]

      await tx
        .update(mhCasingPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhCasingPrize.casingId, casingId))
      await tx
        .update(mhCasingBox)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhCasingBox.casingId, casingId))
      await tx
        .update(mhCasingBoxPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhCasingBoxPrize.casingId, casingId))

      await tx
        .update(mhCasing)
        .set({
          channel: params.channel,
          categoryId: params.category_id,
          name: params.name,
          coverPic: params.cover_pic,
          bigPic: params.big_pic,
          price: yuanToFen(params.price),
          vipLevel: params.vip_level,
          discountsRate: Number(params.discounts_rate),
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
        .where(eq(mhCasing.casingId, casingId))

      const prizeData = await prizeDataHandle(tx, casingId, params.prize_list, now)
      if (prizeData.data.length) {
        await tx.insert(mhCasingPrize).values(prizeData.data)
      }

      const { singleCost, profit, profitRate } = calcCasingProfitFields(
        params.price,
        Number(params.discounts_rate),
        prizeData.singleCost,
      )
      await tx
        .update(mhCasing)
        .set({ singleCost, profit, profitRate })
        .where(eq(mhCasing.casingId, casingId))

      await updateCasingPlayType(tx, { addGoodsIds: prizeData.addGoodsIds, delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof CasingAdminError) throw e
    console.error('[casing/edit]', e)
    throw new CasingAdminError('操作失败')
  }
}

// 对齐 CasingController::baseEdit（不改价格/赏品/折扣）
export async function baseEditCasing(input: {
  casing_id: number
  channel: number
  category_id: number
  name: string
  cover_pic: string
  big_pic: string
  vip_level: number
  hot_value?: number
  tag_text?: string
  tag_color?: string
  tag_bg_color?: string
  weigh: number
  new_user: number
  recommend: number
}): Promise<void> {
  const [casingModel] = await db.select().from(mhCasing).where(eq(mhCasing.casingId, input.casing_id)).limit(1)
  if (!casingModel) throw new CasingAdminError(`${CASING_NAME}未找到`)

  const now = getHongKongNow()
  await db
    .update(mhCasing)
    .set({
      channel: input.channel,
      categoryId: input.category_id,
      name: input.name,
      coverPic: input.cover_pic,
      bigPic: input.big_pic,
      vipLevel: input.vip_level,
      hotValue: Number(input.hot_value ?? 0),
      tagText: input.tag_text ?? '',
      tagColor: input.tag_color ?? '',
      tagBgColor: input.tag_bg_color ?? '',
      weigh: input.weigh,
      newUser: input.new_user,
      recommend: input.recommend,
      updateTime: now,
    })
    .where(eq(mhCasing.casingId, input.casing_id))
}

// 对齐 CasingController::del（软删 casing+prizes+box_prizes，不显式删 boxes）
export async function delCasing(casingId: number): Promise<void> {
  const [casingModel] = await db.select().from(mhCasing).where(eq(mhCasing.casingId, casingId)).limit(1)
  if (!casingModel) throw new CasingAdminError('数据不存在')
  if (casingModel.isRelease === IS_RELEASE_SHOW) {
    throw new CasingAdminError(`${CASING_NAME}未下架`)
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const prizeRows = await tx
        .select({ attrValue: mhCasingPrize.attrValue })
        .from(mhCasingPrize)
        .where(and(
          eq(mhCasingPrize.casingId, casingId),
          eq(mhCasingPrize.attrType, ATTR_TYPE_GOODS),
          eq(mhCasingPrize.status, STATUS_NORMAL),
        ))
      const boxPrizeRows = await tx
        .select({ goodsId: mhCasingBoxPrize.goodsId })
        .from(mhCasingBoxPrize)
        .where(and(
          eq(mhCasingBoxPrize.casingId, casingId),
          eq(mhCasingBoxPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = [
        ...prizeRows.map((r) => r.attrValue),
        ...boxPrizeRows.map((r) => r.goodsId),
      ]

      await tx
        .update(mhCasing)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhCasing.casingId, casingId))

      await tx
        .update(mhCasingPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhCasingPrize.casingId, casingId))

      await tx
        .update(mhCasingBoxPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhCasingBoxPrize.casingId, casingId))

      await updateCasingPlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof CasingAdminError) throw e
    console.error('[casing/del]', e)
    throw new CasingAdminError(e instanceof Error ? e.message : '删除失败')
  }
}

// 对齐 CasingController::release
export async function releaseCasing(casingId: number): Promise<void> {
  const [casingModel] = await db.select().from(mhCasing).where(eq(mhCasing.casingId, casingId)).limit(1)
  if (!casingModel) throw new CasingAdminError('数据不存在')

  const nextRelease = Math.abs(casingModel.isRelease - 1)
  const now = getHongKongNow()
  await db
    .update(mhCasing)
    .set({ isRelease: nextRelease, updateTime: now })
    .where(eq(mhCasing.casingId, casingId))

  if (nextRelease === IS_RELEASE_HIDE) {
    await delHotValue('casing', casingId)
  }
}

// 对齐 CasingService::copy（不拷 tag，重映射 box id，不 updatePlayType）
export async function copyCasing(casingId: number): Promise<void> {
  const [casingModel] = await db.select().from(mhCasing).where(eq(mhCasing.casingId, casingId)).limit(1)
  if (!casingModel) throw new CasingAdminError('数据不存在')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhCasing)
        .values({
          categoryId: casingModel.categoryId,
          channel: casingModel.channel,
          name: casingModel.name,
          coverPic: casingModel.coverPic,
          bigPic: casingModel.bigPic,
          price: casingModel.price,
          vipLevel: casingModel.vipLevel,
          discountsRate: casingModel.discountsRate,
          hotValue: casingModel.hotValue,
          singleCost: casingModel.singleCost,
          profit: casingModel.profit,
          profitRate: casingModel.profitRate,
          isRelease: IS_RELEASE_HIDE,
          recommend: casingModel.recommend,
          newUser: casingModel.newUser,
          weigh: casingModel.weigh,
          createTime: now,
        })
        .returning({ casingId: mhCasing.casingId })
      if (!model) throw new Error('箱子保存失败')

      const casingPrizeData = await tx
        .select({
          attrType: mhCasingPrize.attrType,
          attrValue: mhCasingPrize.attrValue,
          level: mhCasingPrize.level,
          probability: mhCasingPrize.probability,
          status: mhCasingPrize.status,
        })
        .from(mhCasingPrize)
        .where(and(
          eq(mhCasingPrize.casingId, casingId),
          eq(mhCasingPrize.status, STATUS_NORMAL),
        ))

      if (casingPrizeData.length) {
        await tx.insert(mhCasingPrize).values(
          casingPrizeData.map((v) => ({
            casingId: model.casingId,
            attrType: v.attrType,
            attrValue: v.attrValue,
            level: v.level,
            probability: v.probability,
            status: v.status ?? STATUS_NORMAL,
            createTime: now,
          })),
        )
      }

      const casingBoxPrizeData = await tx
        .select({
          goodsId: mhCasingBoxPrize.goodsId,
          casingBoxId: mhCasingBoxPrize.casingBoxId,
          level: mhCasingBoxPrize.level,
          probability: mhCasingBoxPrize.probability,
          status: mhCasingBoxPrize.status,
        })
        .from(mhCasingBoxPrize)
        .where(and(
          eq(mhCasingBoxPrize.casingId, casingId),
          eq(mhCasingBoxPrize.status, STATUS_NORMAL),
        ))

      if (casingBoxPrizeData.length) {
        await tx.insert(mhCasingBoxPrize).values(
          casingBoxPrizeData.map((v) => ({
            casingId: model.casingId,
            goodsId: v.goodsId,
            casingBoxId: v.casingBoxId,
            level: v.level,
            probability: v.probability,
            status: v.status ?? STATUS_NORMAL,
            createTime: now,
          })),
        )
      }

      const casingBoxData = await tx
        .select({
          casingBoxId: mhCasingBox.casingBoxId,
          name: mhCasingBox.name,
          coverPic: mhCasingBox.coverPic,
          status: mhCasingBox.status,
        })
        .from(mhCasingBox)
        .where(and(
          eq(mhCasingBox.casingId, casingId),
          eq(mhCasingBox.status, STATUS_NORMAL),
        ))

      for (const v of casingBoxData) {
        const [newBox] = await tx
          .insert(mhCasingBox)
          .values({
            name: v.name,
            coverPic: v.coverPic,
            status: v.status ?? STATUS_NORMAL,
            casingId: model.casingId,
            createTime: now,
          })
          .returning({ casingBoxId: mhCasingBox.casingBoxId })
        if (!newBox) throw new Error('小箱子保存失败')

        // 把刚复制过来、仍指向旧 box id 的 prize / box_prize 重映射到新 box
        await tx
          .update(mhCasingPrize)
          .set({ attrValue: newBox.casingBoxId })
          .where(and(
            eq(mhCasingPrize.attrType, ATTR_TYPE_BOX),
            eq(mhCasingPrize.casingId, model.casingId),
            eq(mhCasingPrize.attrValue, v.casingBoxId),
          ))

        await tx
          .update(mhCasingBoxPrize)
          .set({ casingBoxId: newBox.casingBoxId })
          .where(and(
            eq(mhCasingBoxPrize.casingId, model.casingId),
            eq(mhCasingBoxPrize.casingBoxId, v.casingBoxId),
          ))
      }
    })
  } catch (e) {
    if (e instanceof CasingAdminError) throw e
    console.error('[casing/copy]', e)
    throw new CasingAdminError('操作失败')
  }
}
