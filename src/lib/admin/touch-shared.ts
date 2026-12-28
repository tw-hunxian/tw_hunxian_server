import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoods, mhTouchPrize } from '@/db/schema'
import { fenToYuan } from '@/lib/client/format'

export const TOUCH_NAME = '对对碰'
export const STATUS_NORMAL = 0
export const STATUS_DELETE = 1
export const IS_RELEASE_HIDE = 0
export const IS_RELEASE_SHOW = 1
export const FROM_TOUCH_ID = 9 // OrderModel::FROM_TOUCH_ID
export const IS_PAY_YES = 1
export const IS_REFUND_NO = 0
export const COMMON_USER = 0
export const PLAY_TYPE_MH_TOUCH = 11 // GoodsModel::GOODS_USE_AREA_TOUCH
export const ACTION_STATUS_CLOUD_SEND = 2
export const ACTION_STATUS_UPGRADE = 40
export const SOURCE_POINTS_MALL = 20
export const SOURCE_BOX_ACTIVITY = 14
export const REWARD_TYPE_PERCENTAGE = 1
export const REWARD_TYPE_INTEGRAL = 2

// 对齐 TouchService::prizeDataHandle 硬编码概率表（百分数，不入库）
export const TOUCH_PRIZE_PROBABILITY: Record<number, number> = {
  0: 0.86,
  1: 2.57,
  2: 9.12,
  3: 17.38,
  4: 21.62,
  5: 19.29,
  6: 13.64,
  7: 8.14,
  8: 4.18,
  9: 1.9,
  10: 1.3,
}

export class TouchAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TouchAdminError'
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

export type PrizeInput = { goods_id: number, touch_num: number }

export type TouchWriteParams = {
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

// 对齐 GoodsModel::checkGoodsIsUse(TouchPrizeModel)
export async function checkTouchGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhTouchPrize.touchPrizeId })
    .from(mhTouchPrize)
    .where(and(
      eq(mhTouchPrize.goodsId, goodsId),
      eq(mhTouchPrize.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_touch = 11）
export async function updateTouchPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_TOUCH)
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
        const stillUsed = await checkTouchGoodsStillUsed(tx, goodsData.goodsId)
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

// 对齐 TouchService::prizeDataHandle：概率硬编码不入库，须覆盖 touch_num 0–10
export async function prizeDataHandle(
  touchId: number,
  prizeList: PrizeInput[],
  nowDate: Date,
): Promise<{
  prizeList: Array<PrizeInput & { touch_id: number, create_time: Date }>
  singleCost: number
}> {
  if (!prizeList.length) {
    throw new TouchAdminError('赏品数据不存在')
  }

  const goodsIds = prizeList.map((p) => p.goods_id)
  const goodsList = goodsIds.length
    ? await db.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
    : []
  const goodsListById = new Map(goodsList.map((g) => [g.goodsId, g]))

  // array_diff(map keys, prize touch_num) 非空 → 缺档
  const present = new Set(prizeList.map((p) => p.touch_num))
  const missing = Object.keys(TOUCH_PRIZE_PROBABILITY)
    .map(Number)
    .filter((k) => !present.has(k))
  if (missing.length) {
    throw new TouchAdminError('对碰赏品配置错误')
  }

  let singleCost = 0
  const out: Array<PrizeInput & { touch_id: number, create_time: Date }> = []

  for (const v of prizeList) {
    const g = goodsListById.get(v.goods_id)
    if (g) {
      // fenToYuan(cost, null) * map[touch_num] / 100
      singleCost += fenToYuan(g.costPrice, null) * TOUCH_PRIZE_PROBABILITY[v.touch_num] / 100
    }
    out.push({
      goods_id: v.goods_id,
      touch_num: v.touch_num,
      touch_id: touchId,
      create_time: nowDate,
    })
  }

  return { prizeList: out, singleCost }
}

// 对齐 TouchService 盈亏：同无限赏（仅 discounts_rate，无佣金）
export function calcTouchProfitFields(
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
    const goodsId = Number(row.goods_id)
    const touchNum = Number(row.touch_num)
    if (!Number.isInteger(goodsId) || !Number.isInteger(touchNum)) return null
    list.push({ goods_id: goodsId, touch_num: touchNum })
  }
  return list
}

export function parseWriteBody(body: Record<string, unknown>): { ok: true, data: TouchWriteParams } | { ok: false, msg: string } {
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
  if (body.hot_value != null && body.hot_value !== '' && !Number.isInteger(Number(body.hot_value))) {
    return { ok: false, msg: '热度值格式不正确' }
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
