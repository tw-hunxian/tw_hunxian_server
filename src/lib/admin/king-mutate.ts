import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhKing, mhKingPrize } from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { delHotValue } from '@/lib/client/hot-value'
import {
  KING_NAME,
  KingAdminError,
  type KingWriteParams,
  calcKingProfitFields,
  IS_RELEASE_HIDE,
  IS_RELEASE_SHOW,
  type PrizeInput,
  prizeDataHandle,
  STATUS_DELETE,
  STATUS_NORMAL,
  updateKingPlayType,
} from '@/lib/admin/king-shared'

export { KingAdminError }

// 对齐 KingService::computeProfit
export async function computeProfit(params: {
  price: number
  discounts_rate?: number
  commission_rate: number
  prize_list: PrizeInput[]
}): Promise<{ single_cost: number, profit: number, profit_rate: number }> {
  const prizeData = await prizeDataHandle(0, params.prize_list, getHongKongNow())
  const { singleCost, profit, profitRate } = calcKingProfitFields(
    params.price,
    Number(params.discounts_rate ?? 0),
    Number(params.commission_rate),
    prizeData.singleCost,
  )
  return { single_cost: singleCost, profit, profit_rate: profitRate }
}

// 对齐 KingService::addHandle
export async function addKing(params: KingWriteParams): Promise<void> {
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhKing)
        .values({
          channel: params.channel,
          categoryId: params.category_id,
          name: params.name,
          coverPic: params.cover_pic,
          bigPic: params.big_pic,
          price: yuanToFen(params.price),
          vipLevel: params.vip_level,
          discountsRate: Number(params.discounts_rate),
          commissionRate: Number(params.commission_rate),
          commissionExpire: Number(params.commission_expire ?? 0),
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
        .returning({ kingId: mhKing.kingId })

      if (!model) throw new Error('盒子保存失败')

      const prizeData = await prizeDataHandle(model.kingId, params.prize_list, now)
      if (prizeData.prizeList.length) {
        await tx.insert(mhKingPrize).values(
          prizeData.prizeList.map((v) => ({
            kingId: v.king_id,
            goodsId: v.goods_id,
            level: v.level,
            probability: v.probability,
            isKing: v.is_king,
            status: STATUS_NORMAL,
            createTime: v.create_time,
          })),
        )
      }

      const { singleCost, profit, profitRate } = calcKingProfitFields(
        params.price,
        Number(params.discounts_rate),
        Number(params.commission_rate),
        prizeData.singleCost,
      )
      await tx
        .update(mhKing)
        .set({ singleCost, profit, profitRate })
        .where(eq(mhKing.kingId, model.kingId))

      const addGoodsIds = params.prize_list.map((p) => p.goods_id)
      await updateKingPlayType(tx, { addGoodsIds, delGoodsIds: [] }, now)
    })
  } catch (e) {
    if (e instanceof KingAdminError) throw e
    console.error('[king/add]', e)
    throw new KingAdminError('操作失败')
  }
}

// 对齐 KingService::editHandle + Controller 前置校验
export async function editKing(kingId: number, params: KingWriteParams): Promise<void> {
  const [kingModel] = await db.select().from(mhKing).where(eq(mhKing.kingId, kingId)).limit(1)
  if (!kingModel) throw new KingAdminError(`${KING_NAME}未找到`)
  if (kingModel.isRelease !== IS_RELEASE_HIDE) {
    throw new KingAdminError(`${KING_NAME}未下架`)
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const delPrizeRows = await tx
        .select({ goodsId: mhKingPrize.goodsId })
        .from(mhKingPrize)
        .where(and(
          eq(mhKingPrize.kingId, kingId),
          eq(mhKingPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = delPrizeRows.map((r) => r.goodsId)

      // 软删旧赏品后再插入新行（对齐 PHP，非物理删）
      await tx
        .update(mhKingPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhKingPrize.kingId, kingId))

      await tx
        .update(mhKing)
        .set({
          channel: params.channel,
          categoryId: params.category_id,
          name: params.name,
          coverPic: params.cover_pic,
          bigPic: params.big_pic,
          price: yuanToFen(params.price),
          vipLevel: params.vip_level,
          discountsRate: Number(params.discounts_rate),
          commissionRate: Number(params.commission_rate),
          commissionExpire: Number(params.commission_expire ?? 0),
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
        .where(eq(mhKing.kingId, kingId))

      const prizeData = await prizeDataHandle(kingId, params.prize_list, now)
      if (prizeData.prizeList.length) {
        await tx.insert(mhKingPrize).values(
          prizeData.prizeList.map((v) => ({
            kingId: v.king_id,
            goodsId: v.goods_id,
            level: v.level,
            probability: v.probability,
            isKing: v.is_king,
            status: STATUS_NORMAL,
            createTime: v.create_time,
          })),
        )
      }

      const { singleCost, profit, profitRate } = calcKingProfitFields(
        params.price,
        Number(params.discounts_rate),
        Number(params.commission_rate),
        prizeData.singleCost,
      )
      await tx
        .update(mhKing)
        .set({ singleCost, profit, profitRate })
        .where(eq(mhKing.kingId, kingId))

      const addGoodsIds = params.prize_list.map((p) => p.goods_id)
      await updateKingPlayType(tx, { addGoodsIds, delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof KingAdminError) throw e
    console.error('[king/edit]', e)
    throw new KingAdminError('操作失败')
  }
}

// 对齐 KingController::baseEdit（不改价格/折扣/佣金/赏品）
export async function baseEditKing(input: {
  king_id: number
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
  const [kingModel] = await db.select().from(mhKing).where(eq(mhKing.kingId, input.king_id)).limit(1)
  if (!kingModel) throw new KingAdminError(`${KING_NAME}未找到`)

  const now = getHongKongNow()
  await db
    .update(mhKing)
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
    .where(eq(mhKing.kingId, input.king_id))
}

// 对齐 KingController::del
export async function delKing(kingId: number): Promise<void> {
  const [kingModel] = await db.select().from(mhKing).where(eq(mhKing.kingId, kingId)).limit(1)
  if (!kingModel) throw new KingAdminError(`${KING_NAME}未找到`)
  if (kingModel.isRelease === IS_RELEASE_SHOW) {
    throw new KingAdminError(`${KING_NAME}未下架`)
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhKing)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhKing.kingId, kingId))

      const prizeRows = await tx
        .select({ goodsId: mhKingPrize.goodsId })
        .from(mhKingPrize)
        .where(and(
          eq(mhKingPrize.kingId, kingId),
          eq(mhKingPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = prizeRows.map((r) => r.goodsId)

      await tx
        .update(mhKingPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhKingPrize.kingId, kingId))

      await updateKingPlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof KingAdminError) throw e
    console.error('[king/del]', e)
    throw new KingAdminError(e instanceof Error ? e.message : '删除失败')
  }
}

// 对齐 KingController::release（下架时 delHotValue('king', id)）
export async function releaseKing(kingId: number): Promise<void> {
  const [kingModel] = await db.select().from(mhKing).where(eq(mhKing.kingId, kingId)).limit(1)
  if (!kingModel) throw new KingAdminError(`${KING_NAME}未找到`)

  const nextRelease = Math.abs(kingModel.isRelease - 1)
  const now = getHongKongNow()
  await db
    .update(mhKing)
    .set({ isRelease: nextRelease, updateTime: now })
    .where(eq(mhKing.kingId, kingId))

  if (nextRelease === IS_RELEASE_HIDE) {
    await delHotValue('king', kingId)
  }
}

// 对齐 KingService::boxCopy（不拷 tag，拷佣金与盈亏；不 updatePlayType）
export async function copyKing(kingId: number): Promise<void> {
  const [kingModel] = await db.select().from(mhKing).where(eq(mhKing.kingId, kingId)).limit(1)
  if (!kingModel) throw new KingAdminError(`${KING_NAME}未找到`)

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhKing)
        .values({
          categoryId: kingModel.categoryId,
          channel: kingModel.channel,
          name: kingModel.name,
          coverPic: kingModel.coverPic,
          bigPic: kingModel.bigPic,
          price: kingModel.price,
          vipLevel: kingModel.vipLevel,
          discountsRate: kingModel.discountsRate,
          commissionRate: kingModel.commissionRate,
          commissionExpire: kingModel.commissionExpire ?? 0,
          hotValue: kingModel.hotValue,
          singleCost: kingModel.singleCost,
          profit: kingModel.profit,
          profitRate: kingModel.profitRate,
          isRelease: IS_RELEASE_HIDE,
          recommend: kingModel.recommend,
          newUser: kingModel.newUser,
          weigh: kingModel.weigh,
          createTime: now,
        })
        .returning({ kingId: mhKing.kingId })
      if (!model) throw new Error('盒子保存失败')

      const prizeList = await tx
        .select({
          goodsId: mhKingPrize.goodsId,
          level: mhKingPrize.level,
          probability: mhKingPrize.probability,
          isKing: mhKingPrize.isKing,
        })
        .from(mhKingPrize)
        .where(and(
          eq(mhKingPrize.kingId, kingId),
          eq(mhKingPrize.status, STATUS_NORMAL),
        ))

      if (prizeList.length) {
        await tx.insert(mhKingPrize).values(
          prizeList.map((v) => ({
            kingId: model.kingId,
            goodsId: v.goodsId,
            level: v.level,
            probability: v.probability,
            isKing: v.isKing,
            status: STATUS_NORMAL,
            createTime: now,
          })),
        )
      }
    })
  } catch (e) {
    if (e instanceof KingAdminError) throw e
    console.error('[king/copy]', e)
    throw new KingAdminError('操作失败')
  }
}
