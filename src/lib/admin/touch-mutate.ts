import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhTouch, mhTouchPrize } from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { delHotValue } from '@/lib/client/hot-value'
import {
  TOUCH_NAME,
  TouchAdminError,
  type TouchWriteParams,
  calcTouchProfitFields,
  IS_RELEASE_HIDE,
  IS_RELEASE_SHOW,
  type PrizeInput,
  prizeDataHandle,
  STATUS_DELETE,
  STATUS_NORMAL,
  updateTouchPlayType,
} from '@/lib/admin/touch-shared'

export { TouchAdminError }

// 对齐 TouchService::computeProfit
export async function computeProfit(params: {
  price: number
  discounts_rate?: number
  prize_list: PrizeInput[]
}): Promise<{ single_cost: number, profit: number, profit_rate: number }> {
  const prizeData = await prizeDataHandle(0, params.prize_list, getHongKongNow())
  const { singleCost, profit, profitRate } = calcTouchProfitFields(
    params.price,
    Number(params.discounts_rate ?? 0),
    prizeData.singleCost,
  )
  return { single_cost: singleCost, profit, profit_rate: profitRate }
}

// 对齐 TouchService::addHandle
export async function addTouch(params: TouchWriteParams): Promise<void> {
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhTouch)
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
          // 库列 NOT NULL，先占 0，赏品算完后再 update
          singleCost: 0,
          profit: 0,
          profitRate: 0,
          createTime: now,
        })
        .returning({ touchId: mhTouch.touchId })

      if (!model) throw new Error('盒子保存失败')

      const prizeData = await prizeDataHandle(model.touchId, params.prize_list, now)
      if (prizeData.prizeList.length) {
        await tx.insert(mhTouchPrize).values(
          prizeData.prizeList.map((v) => ({
            touchId: v.touch_id,
            goodsId: v.goods_id,
            touchNum: v.touch_num,
            status: STATUS_NORMAL,
            createTime: v.create_time,
          })),
        )
      }

      const { singleCost, profit, profitRate } = calcTouchProfitFields(
        params.price,
        Number(params.discounts_rate),
        prizeData.singleCost,
      )
      await tx
        .update(mhTouch)
        .set({ singleCost, profit, profitRate })
        .where(eq(mhTouch.touchId, model.touchId))

      const addGoodsIds = params.prize_list.map((p) => p.goods_id)
      await updateTouchPlayType(tx, { addGoodsIds, delGoodsIds: [] }, now)
    })
  } catch (e) {
    if (e instanceof TouchAdminError) throw e
    console.error('[touch/add]', e)
    throw new TouchAdminError('操作失败')
  }
}

// 对齐 TouchService::editHandle + Controller 前置校验（仅下架可编辑）
export async function editTouch(touchId: number, params: TouchWriteParams): Promise<void> {
  const [touchModel] = await db.select().from(mhTouch).where(eq(mhTouch.touchId, touchId)).limit(1)
  if (!touchModel) throw new TouchAdminError(`${TOUCH_NAME}未找到`)
  if (touchModel.isRelease !== IS_RELEASE_HIDE) {
    throw new TouchAdminError(`${TOUCH_NAME}未下架`)
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const delPrizeRows = await tx
        .select({ goodsId: mhTouchPrize.goodsId })
        .from(mhTouchPrize)
        .where(and(
          eq(mhTouchPrize.touchId, touchId),
          eq(mhTouchPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = delPrizeRows.map((r) => r.goodsId)

      // 软删旧赏品后再插入新行
      await tx
        .update(mhTouchPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhTouchPrize.touchId, touchId))

      await tx
        .update(mhTouch)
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
        .where(eq(mhTouch.touchId, touchId))

      const prizeData = await prizeDataHandle(touchId, params.prize_list, now)
      if (prizeData.prizeList.length) {
        await tx.insert(mhTouchPrize).values(
          prizeData.prizeList.map((v) => ({
            touchId: v.touch_id,
            goodsId: v.goods_id,
            touchNum: v.touch_num,
            status: STATUS_NORMAL,
            createTime: v.create_time,
          })),
        )
      }

      const { singleCost, profit, profitRate } = calcTouchProfitFields(
        params.price,
        Number(params.discounts_rate),
        prizeData.singleCost,
      )
      await tx
        .update(mhTouch)
        .set({ singleCost, profit, profitRate })
        .where(eq(mhTouch.touchId, touchId))

      const addGoodsIds = params.prize_list.map((p) => p.goods_id)
      await updateTouchPlayType(tx, { addGoodsIds, delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof TouchAdminError) throw e
    console.error('[touch/edit]', e)
    throw new TouchAdminError('操作失败')
  }
}

// 对齐 TouchController::baseEdit（不改价格/折扣/赏品）
export async function baseEditTouch(input: {
  touch_id: number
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
  const [touchModel] = await db.select().from(mhTouch).where(eq(mhTouch.touchId, input.touch_id)).limit(1)
  if (!touchModel) throw new TouchAdminError('数据不存在')

  const now = getHongKongNow()
  await db
    .update(mhTouch)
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
    .where(eq(mhTouch.touchId, input.touch_id))
}

// 对齐 TouchController::del（上架中禁止删）
export async function delTouch(touchId: number): Promise<void> {
  const [touchModel] = await db.select().from(mhTouch).where(eq(mhTouch.touchId, touchId)).limit(1)
  if (!touchModel) throw new TouchAdminError('数据不存在')
  if (touchModel.isRelease === IS_RELEASE_SHOW) {
    throw new TouchAdminError(`${TOUCH_NAME}未下架`)
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhTouch)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhTouch.touchId, touchId))

      const prizeRows = await tx
        .select({ goodsId: mhTouchPrize.goodsId })
        .from(mhTouchPrize)
        .where(and(
          eq(mhTouchPrize.touchId, touchId),
          eq(mhTouchPrize.status, STATUS_NORMAL),
        ))
      const delGoodsIds = prizeRows.map((r) => r.goodsId)

      await tx
        .update(mhTouchPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhTouchPrize.touchId, touchId))

      await updateTouchPlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof TouchAdminError) throw e
    console.error('[touch/del]', e)
    throw new TouchAdminError(e instanceof Error ? e.message : '删除失败')
  }
}

// 对齐 TouchController::release（下架时 delHotValue('touch', id)）
export async function releaseTouch(touchId: number): Promise<void> {
  const [touchModel] = await db.select().from(mhTouch).where(eq(mhTouch.touchId, touchId)).limit(1)
  if (!touchModel) throw new TouchAdminError('数据不存在')

  const nextRelease = Math.abs(touchModel.isRelease - 1)
  const now = getHongKongNow()
  await db
    .update(mhTouch)
    .set({ isRelease: nextRelease, updateTime: now })
    .where(eq(mhTouch.touchId, touchId))

  if (nextRelease === IS_RELEASE_HIDE) {
    await delHotValue('touch', touchId)
  }
}

// 对齐 TouchService::boxCopy（不拷 tag，拷盈亏；不 updatePlayType）
export async function copyTouch(touchId: number): Promise<void> {
  const [touchModel] = await db.select().from(mhTouch).where(eq(mhTouch.touchId, touchId)).limit(1)
  if (!touchModel) throw new TouchAdminError('数据不存在')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhTouch)
        .values({
          categoryId: touchModel.categoryId,
          channel: touchModel.channel,
          name: touchModel.name,
          coverPic: touchModel.coverPic,
          bigPic: touchModel.bigPic,
          price: touchModel.price,
          vipLevel: touchModel.vipLevel,
          discountsRate: touchModel.discountsRate,
          hotValue: touchModel.hotValue,
          singleCost: touchModel.singleCost,
          profit: touchModel.profit,
          profitRate: touchModel.profitRate,
          isRelease: IS_RELEASE_HIDE,
          recommend: touchModel.recommend,
          newUser: touchModel.newUser,
          weigh: touchModel.weigh,
          createTime: now,
        })
        .returning({ touchId: mhTouch.touchId })
      if (!model) throw new Error('盒子保存失败')

      const prizeList = await tx
        .select({
          goodsId: mhTouchPrize.goodsId,
          touchNum: mhTouchPrize.touchNum,
        })
        .from(mhTouchPrize)
        .where(and(
          eq(mhTouchPrize.touchId, touchId),
          eq(mhTouchPrize.status, STATUS_NORMAL),
        ))

      if (prizeList.length) {
        await tx.insert(mhTouchPrize).values(
          prizeList.map((v) => ({
            touchId: model.touchId,
            goodsId: v.goodsId,
            touchNum: v.touchNum,
            status: STATUS_NORMAL,
            createTime: now,
          })),
        )
      }
    })
  } catch (e) {
    if (e instanceof TouchAdminError) throw e
    console.error('[touch/copy]', e)
    throw new TouchAdminError('操作失败')
  }
}
