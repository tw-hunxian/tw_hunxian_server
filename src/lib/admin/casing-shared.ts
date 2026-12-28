import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhCasingBoxPrize, mhCasingPrize, mhGoods } from '@/db/schema'
import { percentageToInt } from '@/lib/client/format'

export const CASING_NAME = '箱子赏'
export const STATUS_NORMAL = 0
export const STATUS_DELETE = 1
export const IS_RELEASE_HIDE = 0
export const IS_RELEASE_SHOW = 1
export const FROM_CASING_ID = 6 // OrderModel::FROM_CASING_ID
export const IS_PAY_YES = 1
export const IS_REFUND_NO = 0
export const COMMON_USER = 0
export const PLAY_TYPE_MH_CASING = 7 // GoodsModel::GOODS_USE_AREA_CASING
export const TOTAL_PROBABILITY = 100000
export const ATTR_TYPE_GOODS = 1
export const ATTR_TYPE_BOX = 2
export const ACTION_STATUS_UNBOX = 5
export const SOURCE_CASING = 6
export const ACTION_STATUS_CLOUD_SEND = 2
export const ACTION_STATUS_UPGRADE = 40
export const SOURCE_POINTS_MALL = 20
export const SOURCE_BOX_ACTIVITY = 14
export const REWARD_TYPE_PERCENTAGE = 1
export const REWARD_TYPE_INTEGRAL = 2

export class CasingAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CasingAdminError'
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

export type PrizeGoodsInput = {
  goods_id: number
  level: number
  probability: number
}

export type PrizeGoodsItem = PrizeGoodsInput & { attr_type: 1 }

export type PrizeBoxItem = {
  attr_type: 2
  name: string
  cover_pic: string
  level: number
  probability: number
  goods_list: PrizeGoodsInput[]
}

export type PrizeInput = PrizeGoodsItem | PrizeBoxItem

export type CasingWriteParams = {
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

// 对齐 GoodsModel::checkCasing
export async function checkCasingGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [prizeHit] = await tx
    .select({ id: mhCasingPrize.casingPrizeId })
    .from(mhCasingPrize)
    .where(and(
      eq(mhCasingPrize.attrType, ATTR_TYPE_GOODS),
      eq(mhCasingPrize.attrValue, goodsId),
      eq(mhCasingPrize.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (prizeHit) return true

  const [boxHit] = await tx
    .select({ id: mhCasingBoxPrize.casingBoxPrizeId })
    .from(mhCasingBoxPrize)
    .where(and(
      eq(mhCasingBoxPrize.goodsId, goodsId),
      eq(mhCasingBoxPrize.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!boxHit
}

// 对齐 GoodsModel::updatePlayType（mh_casing = 7）
export async function updateCasingPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_CASING)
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
        const stillUsed = await checkCasingGoodsStillUsed(tx, goodsData.goodsId)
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

// 对齐 CasingService::validateProbability
export function validateProbability(prizeList: PrizeInput[]): void {
  let total = 0
  for (const value of prizeList) {
    if (value.attr_type === ATTR_TYPE_BOX) {
      let childTotal = 0
      for (const item of value.goods_list) {
        childTotal += percentageToInt(item.probability)
      }
      if (childTotal !== TOTAL_PROBABILITY) {
        throw new CasingAdminError('概率不为100%')
      }
    }
    total += percentageToInt(value.probability)
  }
  if (total !== TOTAL_PROBABILITY) {
    throw new CasingAdminError('概率不为100%')
  }
}

// 对齐 BoundlessService 盈亏公式（含 discounts_rate）
export function calcCasingProfitFields(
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

export function parsePrizeList(raw: unknown): PrizeInput[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const list: PrizeInput[] = []
  for (const p of raw) {
    const row = p as Record<string, unknown>
    const attrType = Number(row.attr_type)
    const level = Number(row.level)
    const probability = Number(row.probability)
    if (!Number.isInteger(level) || !Number.isFinite(probability)) return null

    if (attrType === ATTR_TYPE_GOODS) {
      const goodsId = Number(row.goods_id)
      if (!Number.isInteger(goodsId) || goodsId < 1) return null
      list.push({ attr_type: 1, goods_id: goodsId, level, probability })
      continue
    }

    if (attrType === ATTR_TYPE_BOX) {
      const name = row.name != null ? String(row.name) : ''
      const coverPic = row.cover_pic != null ? String(row.cover_pic) : ''
      if (!name || !coverPic) return null
      if (!Array.isArray(row.goods_list) || row.goods_list.length === 0) return null
      const goodsList: PrizeGoodsInput[] = []
      for (const g of row.goods_list) {
        const gr = g as Record<string, unknown>
        const goodsId = Number(gr.goods_id)
        const gLevel = Number(gr.level)
        const gProb = Number(gr.probability)
        if (!Number.isInteger(goodsId) || goodsId < 1) return null
        if (!Number.isInteger(gLevel) || !Number.isFinite(gProb)) return null
        goodsList.push({ goods_id: goodsId, level: gLevel, probability: gProb })
      }
      list.push({
        attr_type: 2,
        name,
        cover_pic: coverPic,
        level,
        probability,
        goods_list: goodsList,
      })
      continue
    }

    return null
  }
  return list
}

export function parseWriteBody(
  body: Record<string, unknown>,
): { ok: true, data: CasingWriteParams } | { ok: false, msg: string } {
  const channel = Number(body.channel)
  const categoryId = Number(body.category_id)
  const name = body.name != null ? String(body.name) : ''
  const coverPic = body.cover_pic != null ? String(body.cover_pic) : ''
  const bigPic = body.big_pic != null ? String(body.big_pic) : ''
  const price = Number(body.price)
  const vipLevel = Number(body.vip_level)
  const discountsRate = Number(body.discounts_rate)
  const weigh = Number(body.weigh)
  const newUser = Number(body.new_user)
  const recommend = Number(body.recommend)

  if (!Number.isInteger(channel)) return { ok: false, msg: '可见平台格式不正确' }
  if (!Number.isInteger(categoryId) || categoryId < 1) return { ok: false, msg: '分类格式不正确' }
  if (!name) return { ok: false, msg: '名称格式不正确' }
  if (!coverPic) return { ok: false, msg: '封面格式不正确' }
  if (!bigPic) return { ok: false, msg: '内部大图格式不正确' }
  if (!Number.isInteger(price)) return { ok: false, msg: '售价格式不正确' }
  if (!Number.isInteger(vipLevel)) return { ok: false, msg: 'VIP等级格式不正确' }
  if (!Number.isInteger(discountsRate)) return { ok: false, msg: '折扣格式不正确' }
  if (!Number.isInteger(weigh)) return { ok: false, msg: '权重格式不正确' }
  if (body.new_user != null && body.new_user !== '' && !Number.isInteger(newUser)) {
    return { ok: false, msg: '新人格式不正确' }
  }
  if (body.recommend != null && body.recommend !== '' && !Number.isInteger(recommend)) {
    return { ok: false, msg: '推荐值格式不正确' }
  }
  if (body.hot_value != null && body.hot_value !== '') {
    const hot = Number(body.hot_value)
    if (!Number.isInteger(hot) || hot < 0 || hot > 9999) {
      return { ok: false, msg: '热度值格式不正确' }
    }
  }
  if (body.tag_text != null && String(body.tag_text).length > 10) {
    return { ok: false, msg: '标签文案格式不正确' }
  }
  if (body.tag_color != null && String(body.tag_color).length > 16) {
    return { ok: false, msg: '标签文字颜色格式不正确' }
  }
  if (body.tag_bg_color != null && String(body.tag_bg_color).length > 16) {
    return { ok: false, msg: '标签背景色格式不正确' }
  }

  const prizeList = parsePrizeList(body.prize_list)
  if (!prizeList) return { ok: false, msg: '赏品列表格式不正确' }

  return {
    ok: true,
    data: {
      channel,
      category_id: categoryId,
      name,
      cover_pic: coverPic,
      big_pic: bigPic,
      price,
      vip_level: vipLevel,
      discounts_rate: discountsRate,
      hot_value: body.hot_value != null && body.hot_value !== '' ? Number(body.hot_value) : 0,
      tag_text: body.tag_text != null ? String(body.tag_text) : '',
      tag_color: body.tag_color != null ? String(body.tag_color) : '',
      tag_bg_color: body.tag_bg_color != null ? String(body.tag_bg_color) : '',
      weigh,
      new_user: Number.isInteger(newUser) ? newUser : 0,
      recommend: Number.isInteger(recommend) ? recommend : 0,
      prize_list: prizeList,
    },
  }
}
