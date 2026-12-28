import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoldenkey, mhGoldenkeyPrize, mhGoldenkeyProbability } from '@/db/schema'
import { percentageToInt, yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import {
  GOLDENKEY_NAME,
  GoldenkeyAdminError,
  type GoldenkeyWriteParams,
  calcGoldenkeyProfitFields,
  IS_RELEASE_HIDE,
  IS_RELEASE_SHOW,
  type PrizeInput,
  prizeDataHandle,
  STATUS_DELETE,
  STATUS_NORMAL,
  updateGoldenkeyPlayType,
} from '@/lib/admin/goldenkey-shared'

export { GoldenkeyAdminError }

// 对齐 GoldenkeyService::computeProfit
export async function computeProfit(params: {
  price: number
  discounts_rate?: number
  prize_list: PrizeInput[]
}): Promise<{ single_cost: number, profit: number, profit_rate: number }> {
  const prizeData = await prizeDataHandle(0, params.prize_list, getHongKongNow())
  const { singleCost, profit, profitRate } = calcGoldenkeyProfitFields(
    params.price,
    Number(params.discounts_rate ?? 0),
    prizeData.singleCost,
  )
  return { single_cost: singleCost, profit, profit_rate: profitRate }
}

// 对齐 GoldenkeyService::addHandle
export async function addGoldenkey(params: GoldenkeyWriteParams): Promise<void> {
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhGoldenkey)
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
          isRelease: IS_RELEASE_HIDE,
          weigh: params.weigh,
          newUser: params.new_user,
          recommend: params.recommend,
          // 库列 NOT NULL 且无默认值，先占 0，赏品算完后再 update
          singleCost: 0,
          profit: 0,
          profitRate: 0,
          createTime: now,
        })
        .returning({ goldenkeyId: mhGoldenkey.goldenkeyId })

      if (!model) throw new Error('盒子保存失败')

      if (params.goldenkey_list.length) {
        await tx.insert(mhGoldenkeyProbability).values(
          params.goldenkey_list.map((v) => ({
            goldenkeyId: model.goldenkeyId,
            level: v.level,
            probability: percentageToInt(v.probability),
            isOpenUpgrade: v.is_open_upgrade,
            upperLimitFloat: v.upper_limit_float,
            lowerLimitFloat: v.lower_limit_float,
            status: STATUS_NORMAL,
            createTime: now,
          })),
        )
      }

      const prizeData = await prizeDataHandle(model.goldenkeyId, params.prize_list, now)
      if (prizeData.prizeList.length) {
        await tx.insert(mhGoldenkeyPrize).values(
          prizeData.prizeList.map((v) => ({
            goldenkeyId: v.goldenkey_id,
            goodsId: v.goods_id,
            level: v.level,
            probability: v.probability,
            status: STATUS_NORMAL,
            createTime: v.create_time,
          })),
        )
      }

      const { singleCost, profit, profitRate } = calcGoldenkeyProfitFields(
        params.price,
        Number(params.discounts_rate),
        prizeData.singleCost,
      )
      await tx
        .update(mhGoldenkey)
        .set({ singleCost, profit, profitRate })
        .where(eq(mhGoldenkey.goldenkeyId, model.goldenkeyId))

      const addGoodsIds = params.prize_list.map((p) => p.goods_id)
      await updateGoldenkeyPlayType(tx, { addGoodsIds, delGoodsIds: [] }, now)
    })
  } catch (e) {
    if (e instanceof GoldenkeyAdminError) throw e
    console.error('[goldenkey/add]', e)
    throw new GoldenkeyAdminError('操作失败')
  }
}

// 对齐 GoldenkeyService::editHandle + Controller 前置校验（仅 is_release=HIDE 可编辑）
export async function editGoldenkey(goldenkeyId: number, params: GoldenkeyWriteParams): Promise<void> {
  const [goldenkeyModel] = await db.select().from(mhGoldenkey).where(eq(mhGoldenkey.goldenkeyId, goldenkeyId)).limit(1)
  if (!goldenkeyModel) throw new GoldenkeyAdminError(`${GOLDENKEY_NAME}未找到`)
  if (goldenkeyModel.isRelease !== IS_RELEASE_HIDE) {
    throw new GoldenkeyAdminError(`${GOLDENKEY_NAME}未下架`)
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const delPrizeRows = await tx
        .select({ goodsId: mhGoldenkeyPrize.goodsId })
        .from(mhGoldenkeyPrize)
        .where(and(
          eq(mhGoldenkeyPrize.goldenkeyId, goldenkeyId),
          eq(mhGoldenkeyPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = delPrizeRows.map((r) => r.goodsId)

      // 软删旧概率+赏品后再插入新行（对齐 PHP）
      await tx
        .update(mhGoldenkeyProbability)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhGoldenkeyProbability.goldenkeyId, goldenkeyId))

      await tx
        .update(mhGoldenkeyPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhGoldenkeyPrize.goldenkeyId, goldenkeyId))

      await tx
        .update(mhGoldenkey)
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
          isRelease: IS_RELEASE_HIDE,
          weigh: params.weigh,
          newUser: params.new_user,
          recommend: params.recommend,
          updateTime: now,
        })
        .where(eq(mhGoldenkey.goldenkeyId, goldenkeyId))

      if (params.goldenkey_list.length) {
        await tx.insert(mhGoldenkeyProbability).values(
          params.goldenkey_list.map((v) => ({
            goldenkeyId,
            level: v.level,
            probability: percentageToInt(v.probability),
            isOpenUpgrade: v.is_open_upgrade,
            upperLimitFloat: v.upper_limit_float,
            lowerLimitFloat: v.lower_limit_float,
            status: STATUS_NORMAL,
            createTime: now,
          })),
        )
      }

      const prizeData = await prizeDataHandle(goldenkeyId, params.prize_list, now)
      if (prizeData.prizeList.length) {
        await tx.insert(mhGoldenkeyPrize).values(
          prizeData.prizeList.map((v) => ({
            goldenkeyId: v.goldenkey_id,
            goodsId: v.goods_id,
            level: v.level,
            probability: v.probability,
            status: STATUS_NORMAL,
            createTime: v.create_time,
          })),
        )
      }

      const { singleCost, profit, profitRate } = calcGoldenkeyProfitFields(
        params.price,
        Number(params.discounts_rate),
        prizeData.singleCost,
      )
      await tx
        .update(mhGoldenkey)
        .set({ singleCost, profit, profitRate })
        .where(eq(mhGoldenkey.goldenkeyId, goldenkeyId))

      const addGoodsIds = params.prize_list.map((p) => p.goods_id)
      await updateGoldenkeyPlayType(tx, { addGoodsIds, delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof GoldenkeyAdminError) throw e
    console.error('[goldenkey/edit]', e)
    throw new GoldenkeyAdminError('操作失败')
  }
}

// 对齐 GoldenkeyController::baseEdit（不改价格/折扣/赏品/概率列表）
export async function baseEditGoldenkey(input: {
  goldenkey_id: number
  channel: number
  category_id: number
  name: string
  cover_pic: string
  big_pic: string
  vip_level: number
  hot_value?: number
  weigh: number
  new_user: number
  recommend: number
}): Promise<void> {
  const [goldenkeyModel] = await db.select().from(mhGoldenkey).where(eq(mhGoldenkey.goldenkeyId, input.goldenkey_id)).limit(1)
  if (!goldenkeyModel) throw new GoldenkeyAdminError(`${GOLDENKEY_NAME}未找到`)

  const now = getHongKongNow()
  await db
    .update(mhGoldenkey)
    .set({
      channel: input.channel,
      categoryId: input.category_id,
      name: input.name,
      coverPic: input.cover_pic,
      bigPic: input.big_pic,
      vipLevel: input.vip_level,
      hotValue: Number(input.hot_value ?? 0),
      weigh: input.weigh,
      newUser: input.new_user,
      recommend: input.recommend,
      updateTime: now,
    })
    .where(eq(mhGoldenkey.goldenkeyId, input.goldenkey_id))
}

// 对齐 GoldenkeyController::del（只软删主表+赏品，不删 probability）
export async function delGoldenkey(goldenkeyId: number): Promise<void> {
  const [goldenkeyModel] = await db.select().from(mhGoldenkey).where(eq(mhGoldenkey.goldenkeyId, goldenkeyId)).limit(1)
  if (!goldenkeyModel) throw new GoldenkeyAdminError('数据不存在')
  if (goldenkeyModel.isRelease === IS_RELEASE_SHOW) {
    throw new GoldenkeyAdminError(`${GOLDENKEY_NAME}未下架`)
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhGoldenkey)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhGoldenkey.goldenkeyId, goldenkeyId))

      const prizeRows = await tx
        .select({ goodsId: mhGoldenkeyPrize.goodsId })
        .from(mhGoldenkeyPrize)
        .where(and(
          eq(mhGoldenkeyPrize.goldenkeyId, goldenkeyId),
          eq(mhGoldenkeyPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = prizeRows.map((r) => r.goodsId)

      await tx
        .update(mhGoldenkeyPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhGoldenkeyPrize.goldenkeyId, goldenkeyId))

      // PHP del 不软删 mh_goldenkey_probability，保持一致
      await updateGoldenkeyPlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof GoldenkeyAdminError) throw e
    console.error('[goldenkey/del]', e)
    throw new GoldenkeyAdminError(e instanceof Error ? e.message : '删除失败')
  }
}

// 对齐 GoldenkeyController::release（PHP 不调 BoxHotValue / delHotValue）
export async function releaseGoldenkey(goldenkeyId: number): Promise<void> {
  const [goldenkeyModel] = await db.select().from(mhGoldenkey).where(eq(mhGoldenkey.goldenkeyId, goldenkeyId)).limit(1)
  if (!goldenkeyModel) throw new GoldenkeyAdminError('数据不存在')

  const nextRelease = Math.abs(goldenkeyModel.isRelease - 1)
  const now = getHongKongNow()
  await db
    .update(mhGoldenkey)
    .set({ isRelease: nextRelease, updateTime: now })
    .where(eq(mhGoldenkey.goldenkeyId, goldenkeyId))
}

// 对齐 GoldenkeyService::boxCopy（拷主表无 tags、概率、赏品；不 updatePlayType）
export async function copyGoldenkey(goldenkeyId: number): Promise<void> {
  const [goldenkeyModel] = await db.select().from(mhGoldenkey).where(eq(mhGoldenkey.goldenkeyId, goldenkeyId)).limit(1)
  if (!goldenkeyModel) throw new GoldenkeyAdminError('数据不存在')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhGoldenkey)
        .values({
          categoryId: goldenkeyModel.categoryId,
          channel: goldenkeyModel.channel,
          name: goldenkeyModel.name,
          coverPic: goldenkeyModel.coverPic,
          bigPic: goldenkeyModel.bigPic,
          price: goldenkeyModel.price,
          vipLevel: goldenkeyModel.vipLevel,
          discountsRate: goldenkeyModel.discountsRate,
          hotValue: goldenkeyModel.hotValue,
          singleCost: goldenkeyModel.singleCost,
          profit: goldenkeyModel.profit,
          profitRate: goldenkeyModel.profitRate,
          isRelease: IS_RELEASE_HIDE,
          recommend: goldenkeyModel.recommend,
          newUser: goldenkeyModel.newUser,
          weigh: goldenkeyModel.weigh,
          createTime: now,
        })
        .returning({ goldenkeyId: mhGoldenkey.goldenkeyId })
      if (!model) throw new Error('盒子保存失败')

      const probabilityList = await tx
        .select({
          level: mhGoldenkeyProbability.level,
          probability: mhGoldenkeyProbability.probability,
          isOpenUpgrade: mhGoldenkeyProbability.isOpenUpgrade,
          upperLimitFloat: mhGoldenkeyProbability.upperLimitFloat,
          lowerLimitFloat: mhGoldenkeyProbability.lowerLimitFloat,
        })
        .from(mhGoldenkeyProbability)
        .where(and(
          eq(mhGoldenkeyProbability.goldenkeyId, goldenkeyId),
          eq(mhGoldenkeyProbability.status, STATUS_NORMAL),
        ))

      if (probabilityList.length) {
        await tx.insert(mhGoldenkeyProbability).values(
          probabilityList.map((v) => ({
            goldenkeyId: model.goldenkeyId,
            level: v.level,
            probability: v.probability,
            isOpenUpgrade: v.isOpenUpgrade,
            upperLimitFloat: v.upperLimitFloat,
            lowerLimitFloat: v.lowerLimitFloat,
            status: STATUS_NORMAL,
            createTime: now,
          })),
        )
      }

      const prizeList = await tx
        .select({
          goodsId: mhGoldenkeyPrize.goodsId,
          level: mhGoldenkeyPrize.level,
          probability: mhGoldenkeyPrize.probability,
        })
        .from(mhGoldenkeyPrize)
        .where(and(
          eq(mhGoldenkeyPrize.goldenkeyId, goldenkeyId),
          eq(mhGoldenkeyPrize.status, STATUS_NORMAL),
        ))

      if (prizeList.length) {
        await tx.insert(mhGoldenkeyPrize).values(
          prizeList.map((v) => ({
            goldenkeyId: model.goldenkeyId,
            goodsId: v.goodsId,
            level: v.level,
            probability: v.probability,
            status: STATUS_NORMAL,
            createTime: now,
          })),
        )
      }
    })
  } catch (e) {
    if (e instanceof GoldenkeyAdminError) throw e
    console.error('[goldenkey/copy]', e)
    throw new GoldenkeyAdminError('操作失败')
  }
}
