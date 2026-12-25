import { and, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhBoutique, mhGoods, mhGoodsBoxPrize, mhGoodsCategory, mhPrizeBag } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { getFullPath, getSourceDomainName, percentageToInt, yuanToFen } from '@/lib/client/format'
import { ACTION_STATUS_GOODSBOX } from '@/lib/client/prize-bag'

export class GoodsMutateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GoodsMutateError'
  }
}

const GOODS_TYPE_BASE = 0
const GOODS_TYPE_BOX = 4
const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const TOTAL_PROBABILITY = 100000 // 对齐 GoodsService::TOTAL_PROBABILITY

// GoodsModel::PALY_TYPE['mh_goods'] = GOODS_USE_AREA_GOODS_BOX = 16
export const PLAY_TYPE_MH_GOODS = 16

export type AddGoodsInput = {
  goodsCategoryId: number
  name: string
  coverPic: string
  bigPic: string
  detail?: string
  priceYuan: number // FE 传元整数
  costPriceYuan: number
  recoveryPriceYuan: number
  goodsType: number // 本批仅 0
  isPresale?: number
  brand?: string
  size?: string
  material?: string
}

export type BoxPrizeInput = {
  goods_id: number
  level: number
  probability: number // 百分比，如 10.5
}

export type AddBoxGoodsInput = {
  goodsCategoryId: number
  name: string
  coverPic: string
  bigPic: string
  prizeList: BoxPrizeInput[]
}

async function assertCategoryExists(goodsCategoryId: number) {
  const [row] = await db
    .select({
      goodsCategoryId: mhGoodsCategory.goodsCategoryId,
      status: mhGoodsCategory.status,
    })
    .from(mhGoodsCategory)
    .where(eq(mhGoodsCategory.goodsCategoryId, goodsCategoryId))
    .limit(1)
  if (!row || row.status === STATUS_DELETE) {
    throw new GoodsMutateError('商品分类不存在')
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// 对齐 GoodsModel::checkGoodsReward：是否仍被其它盒子赏品引用
async function checkGoodsStillInBox(tx: Tx, goodsId: number): Promise<boolean> {
  const [row] = await tx
    .select({ id: mhGoodsBoxPrize.goodsBoxPrizeId })
    .from(mhGoodsBoxPrize)
    .where(and(eq(mhGoodsBoxPrize.goodsId, goodsId), eq(mhGoodsBoxPrize.status, STATUS_NORMAL)))
    .limit(1)
  return !!row
}

// 对齐 GoodsModel::updatePlayType（add + del）；本玩法 checkUse 仅需 GOODS_BOX
async function updatePlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  playType: number,
  now: Date,
) {
  const playKey = String(playType)
  const addIds = [...new Set((goodsIds.addGoodsIds ?? []).filter((id) => Number.isFinite(id) && id > 0))]
  const delIds = [...new Set((goodsIds.delGoodsIds ?? []).filter((id) => Number.isFinite(id) && id > 0))]

  if (delIds.length) {
    const delRows = await tx
      .select({ goodsId: mhGoods.goodsId, playType: mhGoods.playType })
      .from(mhGoods)
      .where(inArray(mhGoods.goodsId, delIds))
    for (const goodsData of delRows) {
      const goodsPlay = goodsData.playType ?? ''
      if (!goodsPlay) continue
      let arr = goodsPlay.split(',').filter(Boolean)
      if (arr.includes(playKey)) {
        // 仅当该玩法下不再使用时才移除 play_type
        const stillUsed = playType === PLAY_TYPE_MH_GOODS
          ? await checkGoodsStillInBox(tx, goodsData.goodsId)
          : true
        if (!stillUsed) {
          arr = arr.filter((k) => k !== playKey)
          arr.sort((a, b) => Number(a) - Number(b))
        }
      }
      const nextPlay = arr.join(',')
      await tx
        .update(mhGoods)
        .set({
          playType: nextPlay,
          isUsed: nextPlay ? 1 : 0,
          updateTime: now,
        })
        .where(eq(mhGoods.goodsId, goodsData.goodsId))
    }
  }

  if (addIds.length) {
    const addRows = await tx
      .select({ goodsId: mhGoods.goodsId, playType: mhGoods.playType })
      .from(mhGoods)
      .where(inArray(mhGoods.goodsId, addIds))
    for (const goodsData of addRows) {
      const goodsPlay = goodsData.playType ?? ''
      const arr = goodsPlay ? goodsPlay.split(',').filter(Boolean) : []
      if (!arr.includes(playKey)) {
        arr.push(playKey)
        arr.sort((a, b) => Number(a) - Number(b))
      }
      await tx
        .update(mhGoods)
        .set({
          playType: arr.join(','),
          isUsed: 1,
          updateTime: now,
        })
        .where(eq(mhGoods.goodsId, goodsData.goodsId))
    }
  }
}

async function updatePlayTypeAdd(
  tx: Tx,
  addGoodsIds: number[],
  playType: number,
  now: Date,
) {
  await updatePlayType(tx, { addGoodsIds, delGoodsIds: [] }, playType, now)
}

// 对齐 GoodsController::addGoods（仅 goods_type=0 普通商品）
export async function addOrdinaryGoods(input: AddGoodsInput): Promise<void> {
  if (input.goodsType !== GOODS_TYPE_BASE) {
    throw new GoodsMutateError('商品类型有误')
  }
  if (!input.goodsCategoryId || input.goodsCategoryId < 1) {
    throw new GoodsMutateError('商品分类不能为空')
  }
  const name = input.name.trim()
  if (!name) throw new GoodsMutateError('名称不能为空')
  if (!input.coverPic) throw new GoodsMutateError('封面图不能为空')
  if (!input.bigPic) throw new GoodsMutateError('详情大图不能为空')

  await assertCategoryExists(input.goodsCategoryId)

  const now = getHongKongNow()
  const price = yuanToFen(input.priceYuan)
  const costPrice = yuanToFen(input.costPriceYuan)
  const recoveryPrice = yuanToFen(input.recoveryPriceYuan)

  const [inserted] = await db
    .insert(mhGoods)
    .values({
      goodsCategoryId: input.goodsCategoryId,
      name,
      coverPic: input.coverPic,
      bigPic: input.bigPic,
      detail: input.detail ?? '',
      price,
      costPrice,
      recoveryPrice,
      goodsType: GOODS_TYPE_BASE,
      isPresale: input.isPresale ?? 0,
      brand: input.brand ?? '',
      size: input.size ?? '',
      material: input.material ?? '',
      status: STATUS_NORMAL,
      createTime: now,
      updateTime: now,
    })
    .returning({ goodsId: mhGoods.goodsId })

  if (!inserted) throw new GoodsMutateError('商品添加失败')
}

// 对齐 GoodsService::prizeDataHandle + addBoxGoods
function prizeDataHandle(
  goodsBoxId: number,
  prizeList: BoxPrizeInput[],
  costByGoodsId: Map<number, number>,
  now: Date,
) {
  if (!prizeList.length) throw new GoodsMutateError('赏品数据不存在')

  let total = 0
  let singleCost = 0
  const rows: {
    goodsBoxId: number
    goodsId: number
    level: number
    probability: number
    status: number
    createTime: Date
  }[] = []

  for (const raw of prizeList) {
    const goodsId = Number(raw.goods_id)
    const level = Number(raw.level)
    const probPct = Number(raw.probability)
    const cost = costByGoodsId.get(goodsId)
    if (cost != null) {
      // 用转换前的百分比算期望成本：cost_price * probability / 100
      singleCost += cost * probPct / 100
    }
    const probability = percentageToInt(probPct)
    total += probability
    rows.push({
      goodsBoxId,
      goodsId,
      level,
      probability,
      status: STATUS_NORMAL,
      createTime: now,
    })
  }

  if (total !== TOTAL_PROBABILITY) {
    throw new GoodsMutateError('概率不为100%')
  }
  return { prizeRows: rows, singleCost }
}

export async function addBoxGoods(input: AddBoxGoodsInput): Promise<void> {
  if (!input.goodsCategoryId || input.goodsCategoryId < 1) {
    throw new GoodsMutateError('商品分类不能为空')
  }
  const name = input.name.trim()
  if (!name) throw new GoodsMutateError('名称不能为空')
  if (!input.coverPic) throw new GoodsMutateError('封面图不能为空')
  if (!input.bigPic) throw new GoodsMutateError('详情大图不能为空')
  if (!Array.isArray(input.prizeList) || input.prizeList.length === 0) {
    throw new GoodsMutateError('赏品数据不存在')
  }

  await assertCategoryExists(input.goodsCategoryId)

  const prizeGoodsIds = input.prizeList.map((p) => Number(p.goods_id)).filter((id) => id > 0)
  const goodsRows = prizeGoodsIds.length
    ? await db
        .select({ goodsId: mhGoods.goodsId, costPrice: mhGoods.costPrice })
        .from(mhGoods)
        .where(inArray(mhGoods.goodsId, prizeGoodsIds))
    : []
  const costByGoodsId = new Map(goodsRows.map((g) => [g.goodsId, Number(g.costPrice)]))

  try {
    await db.transaction(async (tx) => {
      const now = getHongKongNow()
      const [box] = await tx
        .insert(mhGoods)
        .values({
          goodsCategoryId: input.goodsCategoryId,
          name,
          coverPic: input.coverPic,
          bigPic: input.bigPic,
          price: 0,
          costPrice: 0,
          recoveryPrice: 0,
          goodsType: GOODS_TYPE_BOX,
          createTime: now,
          updateTime: now,
        })
        .returning({ goodsId: mhGoods.goodsId })

      if (!box) throw new GoodsMutateError('商品盒子保存失败')

      const { prizeRows, singleCost } = prizeDataHandle(box.goodsId, input.prizeList, costByGoodsId, now)
      await tx.insert(mhGoodsBoxPrize).values(prizeRows)

      const priceFen = Math.round(singleCost)
      const updated = await tx
        .update(mhGoods)
        .set({
          price: priceFen,
          costPrice: priceFen,
          recoveryPrice: priceFen,
          updateTime: now,
        })
        .where(eq(mhGoods.goodsId, box.goodsId))
        .returning({ goodsId: mhGoods.goodsId })

      if (!updated.length) throw new GoodsMutateError('商品价格更新失败')

      await updatePlayTypeAdd(tx, prizeGoodsIds, PLAY_TYPE_MH_GOODS, now)
    })
  } catch (e) {
    if (e instanceof GoodsMutateError) throw e
    console.error('[addBoxGoods]', e)
    throw new GoodsMutateError('操作失败')
  }
}

function formatTs(v: unknown): string {
  if (v == null || v === '') return ''
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    return v.replace('T', ' ').replace(/\+08:00$/, '').slice(0, 19)
  }
  const d = v instanceof Date ? v : new Date(String(v))
  if (Number.isNaN(d.getTime())) return String(v)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  const h = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')} ${h}:${get('minute')}:${get('second')}`
}

// 对齐 GoodsController::deleteGoods
export async function deleteGoods(goodsId: number): Promise<void> {
  if (!Number.isInteger(goodsId) || goodsId < 1) {
    throw new GoodsMutateError('商品ID不能为空')
  }

  const [goods] = await db
    .select()
    .from(mhGoods)
    .where(and(eq(mhGoods.goodsId, goodsId), eq(mhGoods.status, STATUS_NORMAL)))
    .limit(1)
  if (!goods) throw new GoodsMutateError('数据不存在')
  if (goods.isUsed === 1) throw new GoodsMutateError('商品已使用')

  const [bagHit] = await db
    .select({ id: mhPrizeBag.prizeBagId })
    .from(mhPrizeBag)
    .where(and(eq(mhPrizeBag.goodsId, goodsId), eq(mhPrizeBag.actionStatus, ACTION_STATUS_GOODSBOX)))
    .limit(1)
  if (bagHit) throw new GoodsMutateError('用户已获得该盲盒商品，请第二天再删除')

  try {
    await db.transaction(async (tx) => {
      const now = getHongKongNow()
      if (goods.goodsType === GOODS_TYPE_BOX) {
        const delPrizeData = await tx
          .select({ goodsId: mhGoodsBoxPrize.goodsId })
          .from(mhGoodsBoxPrize)
          .where(and(eq(mhGoodsBoxPrize.goodsBoxId, goodsId), eq(mhGoodsBoxPrize.status, STATUS_NORMAL)))

        // 对齐旧 where(goods_box_id) 无 status 条件；影响行数为 0 则失败
        const res = await tx
          .update(mhGoodsBoxPrize)
          .set({ status: STATUS_DELETE, updateTime: now })
          .where(eq(mhGoodsBoxPrize.goodsBoxId, goodsId))
          .returning({ id: mhGoodsBoxPrize.goodsBoxPrizeId })
        if (!res.length) {
          throw new GoodsMutateError('盒子赏品删除失败')
        }

        await updatePlayType(
          tx,
          { addGoodsIds: [], delGoodsIds: delPrizeData.map((r) => r.goodsId) },
          PLAY_TYPE_MH_GOODS,
          now,
        )
      }

      const updated = await tx
        .update(mhGoods)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhGoods.goodsId, goodsId))
        .returning({ goodsId: mhGoods.goodsId })
      if (!updated.length) throw new GoodsMutateError('商品删除失败')
    })
  } catch (e) {
    if (e instanceof GoodsMutateError) throw e
    console.error('[deleteGoods]', e)
    throw new GoodsMutateError('操作失败')
  }
}

const GOODS_TYPE_MALL = 1
const GOODS_TYPE_WISH = 2
const GOODS_TYPE_POINTS = 3
const IS_RELEASE_HIDE = 0

// 对齐 GoodsController::restore（盲盒不可恢复；商城类同步下架）
export async function restoreGoods(goodsId: number): Promise<void> {
  if (!Number.isInteger(goodsId) || goodsId < 1) {
    throw new GoodsMutateError('商品ID不能为空')
  }

  const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, goodsId)).limit(1)
  if (!goods) throw new GoodsMutateError('数据不存在')
  if (goods.goodsType === GOODS_TYPE_BOX) {
    throw new GoodsMutateError('盲盒类商品不能恢复')
  }

  const now = getHongKongNow()
  const goodsType = goods.goodsType

  if (goodsType === GOODS_TYPE_MALL || goodsType === GOODS_TYPE_WISH || goodsType === GOODS_TYPE_POINTS) {
    // 商城表未迁完整 schema 时用 raw SQL；表不存在则仅恢复 mh_goods
    try {
      if (goodsType === GOODS_TYPE_MALL) {
        await db.execute(sql`
          UPDATE mh_mall
          SET shelf_status = ${IS_RELEASE_HIDE}, status = ${STATUS_NORMAL}, update_time = ${now}
          WHERE goods_id = ${goodsId}
        `)
      } else if (goodsType === GOODS_TYPE_WISH) {
        await db.execute(sql`
          UPDATE mh_mall_wish
          SET shelf_status = ${IS_RELEASE_HIDE}, status = ${STATUS_NORMAL}, update_time = ${now}
          WHERE goods_id = ${goodsId}
        `)
      } else {
        await db.execute(sql`
          UPDATE mh_points_mall
          SET shelf_status = ${IS_RELEASE_HIDE}, status = ${STATUS_NORMAL}, update_time = ${now}
          WHERE goods_id = ${goodsId}
        `)
      }
    } catch (e) {
      console.error('[restoreGoods] mall sync', e)
      throw new GoodsMutateError('编辑失败')
    }
  }

  const updated = await db
    .update(mhGoods)
    .set({ status: STATUS_NORMAL, updateTime: now })
    .where(eq(mhGoods.goodsId, goodsId))
    .returning({ goodsId: mhGoods.goodsId })
  if (!updated.length) throw new GoodsMutateError('编辑失败')
}

export type EditOrdinaryGoodsInput = {
  goodsId: number
  goodsCategoryId: number
  name: string
  coverPic: string
  bigPic: string
  detail?: string
  priceYuan: number
  costPriceYuan: number
  recoveryPriceYuan: number
  goodsType: number
  isPresale?: number
  status?: number
  brand?: string
  size?: string
  material?: string
}

// 对齐 updateGoods 非盒子分支（本批仅 type=0）
export async function editOrdinaryGoods(input: EditOrdinaryGoodsInput): Promise<void> {
  if (input.goodsType !== GOODS_TYPE_BASE) {
    throw new GoodsMutateError('商品类型有误')
  }
  if (!Number.isInteger(input.goodsId) || input.goodsId < 1) {
    throw new GoodsMutateError('商品ID不能为空')
  }
  if (!input.goodsCategoryId || input.goodsCategoryId < 1) {
    throw new GoodsMutateError('商品分类不能为空')
  }
  const name = input.name.trim()
  if (!name) throw new GoodsMutateError('名称不能为空')
  if (!input.coverPic) throw new GoodsMutateError('封面图不能为空')
  if (!input.bigPic) throw new GoodsMutateError('详情大图不能为空')

  await assertCategoryExists(input.goodsCategoryId)

  const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, input.goodsId)).limit(1)
  if (!goods) throw new GoodsMutateError('数据不存在')

  const now = getHongKongNow()
  const updated = await db
    .update(mhGoods)
    .set({
      goodsCategoryId: input.goodsCategoryId,
      name,
      coverPic: input.coverPic,
      bigPic: input.bigPic,
      detail: input.detail ?? '',
      price: yuanToFen(input.priceYuan),
      costPrice: yuanToFen(input.costPriceYuan),
      recoveryPrice: yuanToFen(input.recoveryPriceYuan),
      goodsType: GOODS_TYPE_BASE,
      isPresale: input.isPresale ?? goods.isPresale ?? 0,
      status: input.status != null ? input.status : goods.status,
      brand: input.brand ?? '',
      size: input.size ?? '',
      material: input.material ?? '',
      updateTime: now,
    })
    .where(eq(mhGoods.goodsId, input.goodsId))
    .returning({ goodsId: mhGoods.goodsId })

  if (!updated.length) throw new GoodsMutateError('编辑失败')
}

export type EditBoxGoodsInput = {
  goodsId: number
  goodsCategoryId: number
  name: string
  coverPic: string
  bigPic: string
  prizeList: BoxPrizeInput[]
}

// 对齐 GoodsService::editBoxGoods
export async function editBoxGoods(input: EditBoxGoodsInput): Promise<void> {
  if (!Number.isInteger(input.goodsId) || input.goodsId < 1) {
    throw new GoodsMutateError('商品ID不能为空')
  }
  if (!input.goodsCategoryId || input.goodsCategoryId < 1) {
    throw new GoodsMutateError('商品分类不能为空')
  }
  const name = input.name.trim()
  if (!name) throw new GoodsMutateError('名称不能为空')
  if (!input.coverPic) throw new GoodsMutateError('封面图不能为空')
  if (!input.bigPic) throw new GoodsMutateError('详情大图不能为空')
  if (!Array.isArray(input.prizeList) || input.prizeList.length === 0) {
    throw new GoodsMutateError('赏品数据不存在')
  }

  await assertCategoryExists(input.goodsCategoryId)

  const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, input.goodsId)).limit(1)
  if (!goods) throw new GoodsMutateError('数据不存在')

  const prizeGoodsIds = input.prizeList.map((p) => Number(p.goods_id)).filter((id) => id > 0)
  const goodsRows = prizeGoodsIds.length
    ? await db
        .select({ goodsId: mhGoods.goodsId, costPrice: mhGoods.costPrice })
        .from(mhGoods)
        .where(inArray(mhGoods.goodsId, prizeGoodsIds))
    : []
  const costByGoodsId = new Map(goodsRows.map((g) => [g.goodsId, Number(g.costPrice)]))

  try {
    await db.transaction(async (tx) => {
      const now = getHongKongNow()
      const delPrizeData = await tx
        .select({ goodsId: mhGoodsBoxPrize.goodsId })
        .from(mhGoodsBoxPrize)
        .where(and(eq(mhGoodsBoxPrize.goodsBoxId, input.goodsId), eq(mhGoodsBoxPrize.status, STATUS_NORMAL)))

      await tx
        .update(mhGoodsBoxPrize)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhGoodsBoxPrize.goodsBoxId, input.goodsId))

      const { prizeRows, singleCost } = prizeDataHandle(input.goodsId, input.prizeList, costByGoodsId, now)
      const priceFen = Math.round(singleCost)

      const updated = await tx
        .update(mhGoods)
        .set({
          goodsCategoryId: input.goodsCategoryId,
          name,
          coverPic: input.coverPic,
          bigPic: input.bigPic,
          goodsType: GOODS_TYPE_BOX,
          price: priceFen,
          costPrice: priceFen,
          recoveryPrice: priceFen,
          updateTime: now,
        })
        .where(eq(mhGoods.goodsId, input.goodsId))
        .returning({ goodsId: mhGoods.goodsId })
      if (!updated.length) throw new GoodsMutateError('商品更新失败')

      await tx.insert(mhGoodsBoxPrize).values(prizeRows)

      await updatePlayType(
        tx,
        {
          addGoodsIds: prizeGoodsIds,
          delGoodsIds: delPrizeData.map((r) => r.goodsId),
        },
        PLAY_TYPE_MH_GOODS,
        now,
      )
    })
  } catch (e) {
    if (e instanceof GoodsMutateError) throw e
    console.error('[editBoxGoods]', e)
    throw new GoodsMutateError('操作失败')
  }
}

// 对齐 BoutiqueModel::getCategoryListByName('boundless')
async function getBoundlessLevelDescMap(): Promise<Record<number, string>> {
  const rows = await db
    .select({ levelKey: mhBoutique.levelKey, levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, 'boundless'))
  const map: Record<number, string> = {}
  for (const r of rows) {
    map[Number(r.levelKey)] = r.levelName
  }
  return map
}

// 对齐 GoodsController::detail + GoodsService::prizeListHandle
export async function getGoodsDetail(goodsId: number): Promise<Record<string, unknown>> {
  if (!Number.isInteger(goodsId) || goodsId < 1) {
    throw new GoodsMutateError('商品ID不能为空')
  }

  const [goods] = await db
    .select()
    .from(mhGoods)
    .where(and(eq(mhGoods.goodsId, goodsId), eq(mhGoods.status, STATUS_NORMAL)))
    .limit(1)
  if (!goods) throw new GoodsMutateError('数据不存在')

  const domain = await getSourceDomainName()
  const result: Record<string, unknown> = {
    goods_id: goods.goodsId,
    goods_category_id: goods.goodsCategoryId,
    name: goods.name,
    cover_pic: goods.coverPic ? getFullPath(goods.coverPic, domain) : '',
    big_pic: goods.bigPic ? getFullPath(goods.bigPic, domain) : '',
    detail: goods.detail ?? '',
    price: Number(goods.price), // 分
    cost_price: Number(goods.costPrice),
    recovery_price: Number(goods.recoveryPrice),
    goods_type: goods.goodsType,
    brand: goods.brand ?? '',
    size: goods.size ?? '',
    material: goods.material ?? '',
    is_presale: goods.isPresale ?? 0,
    is_used: goods.isUsed ?? 0,
    play_type: goods.playType ?? '',
    status: goods.status,
    create_time: formatTs(goods.createTime),
    update_time: formatTs(goods.updateTime),
  }

  if (goods.goodsType === GOODS_TYPE_BOX) {
    const prizeRows = await db.execute(sql`
      SELECT
        gbp.goods_box_prize_id,
        gbp.goods_box_id,
        gbp.goods_id,
        gbp.level,
        gbp.probability,
        gbp.status,
        gbp.create_time,
        gbp.update_time,
        g.name AS goods_name,
        g.cover_pic,
        g.price,
        g.cost_price,
        g.recovery_price,
        g.is_presale
      FROM mh_goods_box_prize AS gbp
      LEFT JOIN mh_goods AS g ON gbp.goods_id = g.goods_id
      WHERE gbp.goods_box_id = ${goodsId}
        AND gbp.status = ${STATUS_NORMAL}
        AND g.status = ${STATUS_NORMAL}
      ORDER BY gbp.goods_box_prize_id DESC
    `)

    const levelMap = await getBoundlessLevelDescMap()
    const prizeList = prizeRows.rows.map((raw) => {
      const r = raw as Record<string, unknown>
      const level = Number(r.level ?? 0)
      const coverRaw = r.cover_pic != null ? String(r.cover_pic) : ''
      return {
        goods_box_prize_id: Number(r.goods_box_prize_id ?? 0),
        goods_box_id: Number(r.goods_box_id ?? 0),
        goods_id: Number(r.goods_id ?? 0),
        level,
        // 库内整数权重；FE 用 /1000 转百分比（对齐旧 detail 原样返回）
        probability: Number(r.probability ?? 0),
        status: Number(r.status ?? 0),
        create_time: formatTs(r.create_time),
        update_time: formatTs(r.update_time),
        goods_name: r.goods_name != null ? String(r.goods_name) : '',
        cover_pic: coverRaw ? getFullPath(coverRaw, domain) : '',
        price: Number(r.price ?? 0),
        cost_price: Number(r.cost_price ?? 0),
        recovery_price: Number(r.recovery_price ?? 0),
        is_presale: Number(r.is_presale ?? 0),
        level_desc: levelMap[level] ?? '未知',
      }
    })

    // 对齐 prizeListHandle：按 level 降序
    prizeList.sort((a, b) => b.level - a.level)
    result.prize_list = prizeList
  }

  return result
}
