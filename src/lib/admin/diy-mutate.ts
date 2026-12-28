import { and, asc, count, desc, eq, inArray, like, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhDiy, mhGoods } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'

export const DIY_NAME = 'DIY赏'
export const STATUS_NORMAL = 0
export const STATUS_DELETE = 1
export const IS_RELEASE_HIDE = 0
export const IS_RELEASE_SHOW = 1
export const PLAY_TYPE_MH_DIY = 5 // GoodsModel::GOODS_USE_AREA_DIY
export const MIN_COST_PRICE_FEN = 3000 // 成本价低于 30 元不可加入

export class DiyAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DiyAdminError'
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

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
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '00'
  const h = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')} ${h}:${get('minute')}:${get('second')}`
}

// 对齐 GoodsModel::checkGoodsIsUse(DiyModel)
async function checkDiyGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhDiy.diyId })
    .from(mhDiy)
    .where(and(eq(mhDiy.goodsId, goodsId), eq(mhDiy.status, STATUS_NORMAL)))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_diy = 5）
async function updateDiyPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_DIY)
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
        const stillUsed = await checkDiyGoodsStillUsed(tx, goodsData.goodsId)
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

export type DiyListParams = {
  page: number
  limit: number
  goodsName: string
  isPresale: number | null
  isRelease: number // -1 不筛
  sortField: string
  sortValue: string
}

// 对齐 DiyModel::getList
export async function getDiyList(params: DiyListParams) {
  const page = Math.max(1, params.page)
  const limit = Math.max(1, params.limit)
  const conditions = [
    eq(mhDiy.status, STATUS_NORMAL),
    eq(mhGoods.status, STATUS_NORMAL),
  ]
  if (params.goodsName) {
    conditions.push(like(mhGoods.name, `%${params.goodsName}%`))
  }
  if (params.isPresale != null) {
    conditions.push(eq(mhGoods.isPresale, params.isPresale))
  }
  if (params.isRelease > -1) {
    conditions.push(eq(mhDiy.isRelease, params.isRelease))
  }
  const where = and(...conditions)

  const [{ total }] = await db
    .select({ total: count() })
    .from(mhDiy)
    .innerJoin(mhGoods, eq(mhDiy.goodsId, mhGoods.goodsId))
    .where(where)

  const orderParts = []
  if (params.sortField === 'price' && (params.sortValue === 'asc' || params.sortValue === 'desc')) {
    orderParts.push(params.sortValue === 'asc' ? asc(mhGoods.price) : desc(mhGoods.price))
  }
  orderParts.push(desc(mhDiy.diyId))

  const rows = await db
    .select({
      diy_id: mhDiy.diyId,
      goods_id: mhDiy.goodsId,
      is_release: mhDiy.isRelease,
      create_time: mhDiy.createTime,
      goods_name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      is_presale: mhGoods.isPresale,
    })
    .from(mhDiy)
    .innerJoin(mhGoods, eq(mhDiy.goodsId, mhGoods.goodsId))
    .where(where)
    .orderBy(...orderParts)
    .limit(limit)
    .offset((page - 1) * limit)

  return {
    total: Number(total),
    page,
    limit,
    list: rows.map((r) => ({
      ...r,
      create_time: formatTs(r.create_time),
    })),
  }
}

// 对齐 DiyController::add
export async function addDiy(goodsIds: number[]): Promise<void> {
  const ids = [...new Set(goodsIds.filter((id) => Number.isInteger(id) && id > 0))]
  if (!ids.length) throw new DiyAdminError('商品ID格式不正确')

  const exists = await db
    .select({ id: mhDiy.diyId })
    .from(mhDiy)
    .where(and(inArray(mhDiy.goodsId, ids), eq(mhDiy.status, STATUS_NORMAL)))
    .limit(1)
  if (exists.length) throw new DiyAdminError('商品重复')

  const tooLow = await db
    .select({ id: mhGoods.goodsId })
    .from(mhGoods)
    .where(and(inArray(mhGoods.goodsId, ids), sql`${mhGoods.costPrice} < ${MIN_COST_PRICE_FEN}`))
    .limit(1)
  if (tooLow.length) throw new DiyAdminError('商品价格太低')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx.insert(mhDiy).values(
        ids.map((goodsId) => ({
          goodsId,
          isRelease: IS_RELEASE_HIDE,
          status: STATUS_NORMAL,
          createTime: now,
        })),
      )
      await updateDiyPlayType(tx, { addGoodsIds: ids, delGoodsIds: [] }, now)
    })
  } catch (e) {
    if (e instanceof DiyAdminError) throw e
    console.error('[diy/add]', e)
    throw new DiyAdminError('添加失败')
  }
}

// 对齐 DiyController::del
export async function delDiy(diyId: number): Promise<void> {
  const [row] = await db.select().from(mhDiy).where(eq(mhDiy.diyId, diyId)).limit(1)
  if (!row) throw new DiyAdminError(`${DIY_NAME}未找到`)
  if (row.isRelease === IS_RELEASE_SHOW) throw new DiyAdminError(`${DIY_NAME}未下架`)

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhDiy)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhDiy.diyId, diyId))
      await updateDiyPlayType(tx, { addGoodsIds: [], delGoodsIds: [row.goodsId] }, now)
    })
  } catch (e) {
    if (e instanceof DiyAdminError) throw e
    console.error('[diy/del]', e)
    throw new DiyAdminError('删除失败')
  }
}

// 对齐 DiyController::release
export async function releaseDiy(diyId: number): Promise<void> {
  const [row] = await db.select().from(mhDiy).where(eq(mhDiy.diyId, diyId)).limit(1)
  if (!row) throw new DiyAdminError(`${DIY_NAME}未找到`)

  const now = getHongKongNow()
  const next = Math.abs(Number(row.isRelease) - 1)
  const updated = await db
    .update(mhDiy)
    .set({ isRelease: next, updateTime: now })
    .where(eq(mhDiy.diyId, diyId))
    .returning({ diyId: mhDiy.diyId })
  if (!updated.length) throw new DiyAdminError('操作失败')
}
