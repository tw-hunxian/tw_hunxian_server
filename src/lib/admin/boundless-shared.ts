import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhBoundlessPrize, mhGoods } from '@/db/schema'
import { fenToYuan, percentageToInt } from '@/lib/client/format'

export const BOUNDLESS_NAME = '无限赏'
export const STATUS_NORMAL = 0
export const STATUS_DELETE = 1
export const IS_RELEASE_HIDE = 0
export const IS_RELEASE_SHOW = 1
export const FROM_BOUNDLESS_ID = 1 // OrderModel::FROM_BOUNDLESS_ID
export const IS_PAY_YES = 1
export const IS_REFUND_NO = 0
export const COMMON_USER = 0
export const PLAY_TYPE_MH_BOUNDLESS = 3 // GoodsModel::GOODS_USE_AREA_BOUNDLESS
export const TOTAL_PROBABILITY = 100000
export const ACTION_STATUS_CLOUD_SEND = 2
export const ACTION_STATUS_UPGRADE = 40
export const SOURCE_POINTS_MALL = 20
export const SOURCE_BOX_ACTIVITY = 14
export const REWARD_TYPE_PERCENTAGE = 1
export const REWARD_TYPE_INTEGRAL = 2

export class BoundlessAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BoundlessAdminError'
  }
}

export function num(v: unknown): number {
  return Number(v ?? 0)
}

export function formatTs(v: unknown): string {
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

export type PrizeInput = { goods_id: number, level: number, probability: number }

export type BoundlessWriteParams = {
  channel: number
  category_id: number
  name: string
  cover_pic: string
  big_pic: string
  price: number // 元整数，入库 yuanToFen
  vip_level: number
  discounts_rate: number
  hot_value?: number
  tag_text?: string
  tag_color?: string
  tag_bg_color?: string
  weigh: number
  new_user: number
  recommend: number
  prize_list: PrizeInput[]
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// 对齐 GoodsModel::checkGoodsIsUse(BoundlessPrizeModel)
export async function checkBoundlessGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhBoundlessPrize.boundlessPrizeId })
    .from(mhBoundlessPrize)
    .where(and(
      eq(mhBoundlessPrize.goodsId, goodsId),
      eq(mhBoundlessPrize.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_boundless = 3）
export async function updateBoundlessPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_BOUNDLESS)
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
        const stillUsed = await checkBoundlessGoodsStillUsed(tx, goodsData.goodsId)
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

// 对齐 BoundlessService::prizeDataHandle
export async function prizeDataHandle(
  boundlessId: number,
  prizeList: PrizeInput[],
  nowDate: Date,
): Promise<{
  prizeList: Array<PrizeInput & { boundless_id: number, probability: number, create_time: Date }>
  singleCost: number
}> {
  if (!prizeList.length) {
    throw new BoundlessAdminError('赏品数据不存在')
  }

  const goodsIds = prizeList.map((p) => p.goods_id)
  const goodsList = goodsIds.length
    ? await db.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
    : []
  const goodsListById = new Map(goodsList.map((g) => [g.goodsId, g]))

  let total = 0
  let singleCost = 0
  const out: Array<PrizeInput & { boundless_id: number, probability: number, create_time: Date }> = []

  for (const v of prizeList) {
    const g = goodsListById.get(v.goods_id)
    if (g) {
      // 概率仍为百分数时：fenToYuan(cost, null) * probability / 100
      singleCost += fenToYuan(g.costPrice, null) * Number(v.probability) / 100
    }
    const probability = percentageToInt(v.probability)
    out.push({
      goods_id: v.goods_id,
      level: v.level,
      probability,
      boundless_id: boundlessId,
      create_time: nowDate,
    })
    total += probability
  }

  if (total !== TOTAL_PROBABILITY) {
    throw new BoundlessAdminError('概率不为100%')
  }

  return { prizeList: out, singleCost }
}

// 对齐 BoundlessService 盈亏：profit_rate 保留 2 位小数（与一番赏整数率不同）
export function calcBoundlessProfitFields(
  priceYuan: number,
  discountsRate: number,
  singleCost: number,
): { singleCost: number, profit: number, profitRate: number } {
  const cost = Math.round(singleCost * 100) / 100
  if (discountsRate > 0) {
    const base = priceYuan * discountsRate / 10
    const profit = Math.round((base - cost) * 100) / 100
    const profitRate = Math.round((profit / base * 100) * 100) / 100
    return { singleCost: cost, profit, profitRate }
  }
  const profit = Math.round((priceYuan - cost) * 100) / 100
  const profitRate = Math.round((profit / priceYuan * 100) * 100) / 100
  return { singleCost: cost, profit, profitRate }
}
