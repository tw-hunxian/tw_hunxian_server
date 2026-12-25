import { eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoods, mhLimitedBox, mhLimitedPrize } from '@/db/schema'
import { fenToYuan, percentageToInt } from '@/lib/client/format'

export const LIMITED_NAME = '一番赏'
export const LIMITED_BOX_NAME = '箱子'
export const STATUS_NORMAL = 0
export const STATUS_DELETE = 1
export const IS_RELEASE_HIDE = 0
export const IS_RELEASE_SHOW = 1
export const FROM_LIMITED_ID = 2
export const IS_PAY_YES = 1
export const IS_REFUND_NO = 0
export const COMMON_USER = 0
export const PLAY_TYPE_MH_LIMITED = 4 // GoodsModel::GOODS_USE_AREA_LIMITED
export const TOTAL_PROBABILITY = 100000
export const ACTION_STATUS_CLOUD_SEND = 2
export const ACTION_STATUS_UPGRADE = 40
export const SOURCE_POINTS_MALL = 20
export const SOURCE_BOX_ACTIVITY = 14
export const REWARD_TYPE_PERCENTAGE = 1
export const REWARD_TYPE_INTEGRAL = 2

export class LimitedAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LimitedAdminError'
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

export type PrizeInput = { goods_id: number, level: number, num: number }
export type GlobalItem = { goods_id: number, num: number, level?: number, send_status?: number }
export type SpecialItem = { goods_id: number, num?: number, level?: number, send_status?: number }

export type LimitedWriteParams = {
  channel: number
  category_id: number
  name: string
  cover_pic: string
  big_pic: string
  price: number // 元整数，入库 yuanToFen
  vip_level: number
  num: number
  limit_num?: number
  hot_value?: number
  tag_text?: string
  tag_color?: string
  tag_bg_color?: string
  new_user: number
  recommend: number
  discounts_rate: number
  weigh: number
  global_data?: GlobalItem[]
  first_data?: SpecialItem | null
  pressure_data?: SpecialItem | null
  last_data?: SpecialItem | null
  prize_list: PrizeInput[]
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// 对齐 GoodsModel::checkLimited：删 play_type 前确认是否仍被一番赏引用
export async function checkLimitedGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [prizeHit] = await tx
    .select({ id: mhLimitedPrize.limitedPrizeId })
    .from(mhLimitedPrize)
    .where(eq(mhLimitedPrize.goodsId, goodsId))
    .limit(1)
  if (prizeHit) return true

  const gid = String(goodsId)
  const rows = await tx.execute(sql`
    SELECT 1 FROM mh_limited_box AS lbox
    WHERE
      (lbox.first_data IS NOT NULL AND lbox.first_data <> '' AND (lbox.first_data::jsonb ->> 'goods_id') = ${gid})
      OR (lbox.last_data IS NOT NULL AND lbox.last_data <> '' AND (lbox.last_data::jsonb ->> 'goods_id') = ${gid})
      OR (lbox.pressure_data IS NOT NULL AND lbox.pressure_data <> '' AND (lbox.pressure_data::jsonb ->> 'goods_id') = ${gid})
      OR (lbox.global_data IS NOT NULL AND lbox.global_data <> '' AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(lbox.global_data::jsonb) elem
        WHERE (elem ->> 'goods_id') = ${gid}
      ))
    LIMIT 1
  `)
  return (rows.rows?.length ?? 0) > 0
}

// 对齐 GoodsModel::updatePlayType（mh_limited = 4）
export async function updateLimitedPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_LIMITED)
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
        const stillUsed = await checkLimitedGoodsStillUsed(tx, goodsData.goodsId)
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

// 对齐 LimitedService::prizeDataHandle
export async function prizeDataHandle(
  limitedId: number,
  prizeList: PrizeInput[],
  nowDate: Date,
): Promise<{
  prizeList: Array<PrizeInput & { limited_id: number, probability: number, create_time: Date }>
  totalNum: number
  totalCost: number
}> {
  if (!prizeList.length) {
    throw new LimitedAdminError('赏品数据不存在')
  }

  const goodsIds = prizeList.map((p) => p.goods_id)
  const goodsList = goodsIds.length
    ? await db.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
    : []
  const goodsListById = new Map(goodsList.map((g) => [g.goodsId, g]))

  const totalNum = prizeList.reduce((s, p) => s + Number(p.num || 0), 0)
  const endKey = prizeList.length - 1
  let totalCost = 0
  let totalProbability = TOTAL_PROBABILITY
  const out: Array<PrizeInput & { limited_id: number, probability: number, create_time: Date }> = []

  for (let key = 0; key < prizeList.length; key++) {
    const value = prizeList[key]
    let probability: number
    if (key === endKey) {
      probability = totalProbability
    } else {
      // 对齐 PHP：percentageToInt(round($value['num'] / $totalNum * 100, 3))
      probability = percentageToInt(Number((value.num / totalNum * 100).toFixed(3)))
      totalProbability -= probability
    }
    out.push({
      ...value,
      limited_id: limitedId,
      probability,
      create_time: nowDate,
    })
    const g = goodsListById.get(value.goods_id)
    if (g) {
      // 对齐 PHP fenToYuan 无 scale：整数元后再 × num
      totalCost += fenToYuan(g.costPrice, null) * value.num
    }
  }

  return { prizeList: out, totalNum, totalCost }
}

export async function getDelGoodsIds(limitedId: number): Promise<number[]> {
  const delGoodsId: number[] = []
  const [limitedBox] = await db
    .select()
    .from(mhLimitedBox)
    .where(eq(mhLimitedBox.limitedId, limitedId))
    .limit(1)
  const limitedPrize = await db
    .select({ goodsId: mhLimitedPrize.goodsId })
    .from(mhLimitedPrize)
    .where(eq(mhLimitedPrize.limitedId, limitedId))

  if (limitedBox) {
    if (limitedBox.globalData) {
      try {
        const globalData = JSON.parse(limitedBox.globalData) as GlobalItem[]
        for (const item of globalData) delGoodsId.push(Number(item.goods_id))
      } catch { /* 脏 JSON 忽略 */ }
    }
    for (const col of [limitedBox.firstData, limitedBox.lastData, limitedBox.pressureData]) {
      if (!col) continue
      try {
        const data = JSON.parse(col) as SpecialItem
        if (data?.goods_id) delGoodsId.push(Number(data.goods_id))
      } catch { /* 脏 JSON 忽略 */ }
    }
  }
  for (const p of limitedPrize) delGoodsId.push(p.goodsId)
  return delGoodsId
}

// 对齐 LimitedService::setSpecialPrizeData
export function setSpecialPrizeData(data: string | null | undefined, isArr = false): string {
  if (!data) return ''
  try {
    const parsed = JSON.parse(data) as unknown
    if (isArr && Array.isArray(parsed)) {
      for (const item of parsed as GlobalItem[]) item.send_status = 0
      return JSON.stringify(parsed)
    }
    if (parsed && typeof parsed === 'object') {
      ;(parsed as SpecialItem).send_status = 0
      return JSON.stringify(parsed)
    }
  } catch {
    return ''
  }
  return ''
}

export function calcProfitFields(
  priceYuan: number,
  discountsRate: number,
  totalCost: number,
  totalNum: number,
): { profit: number, profitRate: number } {
  let totalPrice: number
  if (discountsRate > 0) {
    totalPrice = priceYuan * discountsRate / 10 * totalNum
  } else {
    totalPrice = priceYuan * totalNum
  }
  const profit = Math.round((totalPrice - totalCost) * 100) / 100
  const profitRate = Math.round(profit / totalPrice * 100)
  return { profit, profitRate }
}
