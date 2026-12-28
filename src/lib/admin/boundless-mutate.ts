import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhBoundless, mhBoundlessPrize } from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { delHotValue } from '@/lib/client/hot-value'
import {
  BOUNDLESS_NAME,
  BoundlessAdminError,
  type BoundlessWriteParams,
  calcBoundlessProfitFields,
  IS_RELEASE_HIDE,
  IS_RELEASE_SHOW,
  type PrizeInput,
  prizeDataHandle,
  STATUS_DELETE,
  STATUS_NORMAL,
  updateBoundlessPlayType,
} from '@/lib/admin/boundless-shared'

export { BoundlessAdminError }

// 对齐 BoundlessService::computeProfit
export async function computeProfit(params: {
  price: number
  discounts_rate?: number
  prize_list: PrizeInput[]
}): Promise<{ single_cost: number, profit: number, profit_rate: number }> {
  const prizeData = await prizeDataHandle(0, params.prize_list, getHongKongNow())
  const { singleCost, profit, profitRate } = calcBoundlessProfitFields(
    params.price,
    Number(params.discounts_rate ?? 0),
    prizeData.singleCost,
  )
  return { single_cost: singleCost, profit, profit_rate: profitRate }
}

// 对齐 BoundlessService::addHandle
export async function addBoundless(params: BoundlessWriteParams): Promise<void> {
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhBoundless)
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
          // 库列 NOT NULL 且无默认值，先占 0，赏品算完后再 update
          singleCost: 0,
          profit: 0,
          profitRate: 0,
          createTime: now,
        })
        .returning({ boundlessId: mhBoundless.boundlessId })

      if (!model) throw new Error('盒子保存失败')

      const prizeData = await prizeDataHandle(model.boundlessId, params.prize_list, now)
      if (prizeData.prizeList.length) {
        await tx.insert(mhBoundlessPrize).values(
          prizeData.prizeList.map((v) => ({
            boundlessId: v.boundless_id,
            goodsId: v.goods_id,
            level: v.level,
            probability: v.probability,
            status: STATUS_NORMAL,
            createTime: v.create_time,
          })),
        )
      }

      const { singleCost, profit, profitRate } = calcBoundlessProfitFields(
        params.price,
        Number(params.discounts_rate),
        prizeData.singleCost,
      )
      await tx
        .update(mhBoundless)
        .set({ singleCost, profit, profitRate })
        .where(eq(mhBoundless.boundlessId, model.boundlessId))

      const addGoodsIds = params.prize_list.map((p) => p.goods_id)
      await updateBoundlessPlayType(tx, { addGoodsIds, delGoodsIds: [] }, now)
    })
  } catch (e) {
    if (e instanceof BoundlessAdminError) throw e
    console.error('[boundless/add]', e)
    throw new BoundlessAdminError('操作失败')
  }
}

// 对齐 BoundlessService::editHandle + Controller 前置校验
export async function editBoundless(boundlessId: number, params: BoundlessWriteParams): Promise<void> {
  const [boundlessModel] = await db.select().from(mhBoundless).where(eq(mhBoundless.boundlessId, boundlessId)).limit(1)
  if (!boundlessModel) throw new BoundlessAdminError(`${BOUNDLESS_NAME}未找到`)
  if (boundlessModel.isRelease !== IS_RELEASE_HIDE) {
    throw new BoundlessAdminError(`${BOUNDLESS_NAME}未下架`)
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const delPrizeRows = await tx
        .select({ goodsId: mhBoundlessPrize.goodsId })
        .from(mhBoundlessPrize)
        .where(and(
          eq(mhBoundlessPrize.boundlessId, boundlessId),
          eq(mhBoundlessPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = delPrizeRows.map((r) => r.goodsId)

      // 软删旧赏品后再插入新行（对齐 PHP，非物理删）
      await tx
        .update(mhBoundlessPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhBoundlessPrize.boundlessId, boundlessId))

      await tx
        .update(mhBoundless)
        .set({
          channel: params.channel,
          categoryId: params.category_id,
          name: params.name,
          coverPic: params.cover_pic,
          bigPic: params.big_pic,
          price: yuanToFen(params.price),
          vipLevel: params.vip_level,
          discountsRate: Number(params.discounts_rate),
          hotValue: Number(params.hot_value ?? 0), // PHP edit 写过 isset 强转 bug，按 add 语义取热度值
          tagText: params.tag_text ?? '',
          tagColor: params.tag_color ?? '',
          tagBgColor: params.tag_bg_color ?? '',
          isRelease: IS_RELEASE_HIDE,
          weigh: params.weigh,
          newUser: params.new_user,
          recommend: params.recommend,
          updateTime: now,
        })
        .where(eq(mhBoundless.boundlessId, boundlessId))

      const prizeData = await prizeDataHandle(boundlessId, params.prize_list, now)
      if (prizeData.prizeList.length) {
        await tx.insert(mhBoundlessPrize).values(
          prizeData.prizeList.map((v) => ({
            boundlessId: v.boundless_id,
            goodsId: v.goods_id,
            level: v.level,
            probability: v.probability,
            status: STATUS_NORMAL,
            createTime: v.create_time,
          })),
        )
      }

      const { singleCost, profit, profitRate } = calcBoundlessProfitFields(
        params.price,
        Number(params.discounts_rate),
        prizeData.singleCost,
      )
      await tx
        .update(mhBoundless)
        .set({ singleCost, profit, profitRate })
        .where(eq(mhBoundless.boundlessId, boundlessId))

      const addGoodsIds = params.prize_list.map((p) => p.goods_id)
      await updateBoundlessPlayType(tx, { addGoodsIds, delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof BoundlessAdminError) throw e
    console.error('[boundless/edit]', e)
    throw new BoundlessAdminError('操作失败')
  }
}

// 对齐 BoundlessController::baseEdit（不改价格/赏品/折扣）
export async function baseEditBoundless(input: {
  boundless_id: number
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
  const [boundlessModel] = await db.select().from(mhBoundless).where(eq(mhBoundless.boundlessId, input.boundless_id)).limit(1)
  if (!boundlessModel) throw new BoundlessAdminError(`${BOUNDLESS_NAME}未找到`)

  const now = getHongKongNow()
  await db
    .update(mhBoundless)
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
    .where(eq(mhBoundless.boundlessId, input.boundless_id))
}

// 对齐 BoundlessController::del
export async function delBoundless(boundlessId: number): Promise<void> {
  const [boundlessModel] = await db.select().from(mhBoundless).where(eq(mhBoundless.boundlessId, boundlessId)).limit(1)
  if (!boundlessModel) throw new BoundlessAdminError('数据不存在')
  if (boundlessModel.isRelease === IS_RELEASE_SHOW) {
    throw new BoundlessAdminError(`${BOUNDLESS_NAME}未下架`)
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhBoundless)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhBoundless.boundlessId, boundlessId))

      const prizeRows = await tx
        .select({ goodsId: mhBoundlessPrize.goodsId })
        .from(mhBoundlessPrize)
        .where(and(
          eq(mhBoundlessPrize.boundlessId, boundlessId),
          eq(mhBoundlessPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = prizeRows.map((r) => r.goodsId)

      await tx
        .update(mhBoundlessPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhBoundlessPrize.boundlessId, boundlessId))

      await updateBoundlessPlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof BoundlessAdminError) throw e
    console.error('[boundless/del]', e)
    throw new BoundlessAdminError(e instanceof Error ? e.message : '删除失败')
  }
}

// 对齐 BoundlessController::release
export async function releaseBoundless(boundlessId: number): Promise<void> {
  const [boundlessModel] = await db.select().from(mhBoundless).where(eq(mhBoundless.boundlessId, boundlessId)).limit(1)
  if (!boundlessModel) throw new BoundlessAdminError('数据不存在')

  const nextRelease = Math.abs(boundlessModel.isRelease - 1)
  const now = getHongKongNow()
  await db
    .update(mhBoundless)
    .set({ isRelease: nextRelease, updateTime: now })
    .where(eq(mhBoundless.boundlessId, boundlessId))

  if (nextRelease === IS_RELEASE_HIDE) {
    await delHotValue('boundless', boundlessId)
  }
}

// 对齐 BoundlessService::boxCopy（不拷 tag，不更新 play_type）
export async function copyBoundless(boundlessId: number): Promise<void> {
  const [boundlessModel] = await db.select().from(mhBoundless).where(eq(mhBoundless.boundlessId, boundlessId)).limit(1)
  if (!boundlessModel) throw new BoundlessAdminError('数据不存在')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhBoundless)
        .values({
          categoryId: boundlessModel.categoryId,
          channel: boundlessModel.channel,
          name: boundlessModel.name,
          coverPic: boundlessModel.coverPic,
          bigPic: boundlessModel.bigPic,
          price: boundlessModel.price,
          vipLevel: boundlessModel.vipLevel,
          discountsRate: boundlessModel.discountsRate,
          hotValue: boundlessModel.hotValue,
          singleCost: boundlessModel.singleCost,
          profit: boundlessModel.profit,
          profitRate: boundlessModel.profitRate,
          isRelease: IS_RELEASE_HIDE,
          recommend: boundlessModel.recommend,
          newUser: boundlessModel.newUser,
          weigh: boundlessModel.weigh,
          createTime: now,
        })
        .returning({ boundlessId: mhBoundless.boundlessId })
      if (!model) throw new Error('盒子保存失败')

      const prizeList = await tx
        .select({
          goodsId: mhBoundlessPrize.goodsId,
          level: mhBoundlessPrize.level,
          probability: mhBoundlessPrize.probability,
        })
        .from(mhBoundlessPrize)
        .where(and(
          eq(mhBoundlessPrize.boundlessId, boundlessId),
          eq(mhBoundlessPrize.status, STATUS_NORMAL),
        ))

      if (prizeList.length) {
        await tx.insert(mhBoundlessPrize).values(
          prizeList.map((v) => ({
            boundlessId: model.boundlessId,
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
    if (e instanceof BoundlessAdminError) throw e
    console.error('[boundless/copy]', e)
    throw new BoundlessAdminError('操作失败')
  }
}
