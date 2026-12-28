import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoldenkeyPrize, mhGoods } from '@/db/schema'
import { fenToYuan, percentageToInt } from '@/lib/client/format'

export const GOLDENKEY_NAME = '钥匙赏'
export const STATUS_NORMAL = 0
export const STATUS_DELETE = 1
export const IS_RELEASE_HIDE = 0
export const IS_RELEASE_SHOW = 1
export const FROM_GOLDENKEY_ID = 7 // OrderModel::FROM_GOLDENKEY_ID
export const IS_PAY_YES = 1
export const IS_REFUND_NO = 0
export const COMMON_USER = 0
export const PLAY_TYPE_MH_GOLDENKEY = 9 // GoodsModel::GOODS_USE_AREA_GOLDENKEY
export const TOTAL_PROBABILITY = 100000
export const ACTION_STATUS_CLOUD_SEND = 2
export const ACTION_STATUS_UPGRADE = 40
export const SOURCE_POINTS_MALL = 20
export const SOURCE_BOX_ACTIVITY = 14
export const REWARD_TYPE_PERCENTAGE = 1
export const REWARD_TYPE_INTEGRAL = 2

export class GoldenkeyAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GoldenkeyAdminError'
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

export type GoldenkeyListInput = {
  level: number
  probability: number
  is_open_upgrade: number // 0|1
  upper_limit_float: number // 0-100
  lower_limit_float: number // 0-100
}

export type GoldenkeyWriteParams = {
  channel: number
  category_id: number
  name: string
  cover_pic: string
  big_pic: string
  price: number // 元整数，入库 yuanToFen
  vip_level: number
  discounts_rate: number
  hot_value?: number
  weigh: number
  new_user: number
  recommend: number
  goldenkey_list: GoldenkeyListInput[]
  prize_list: PrizeInput[]
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// 对齐 GoodsModel::checkGoodsIsUse(GoldenkeyPrizeModel)
export async function checkGoldenkeyGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhGoldenkeyPrize.goldenkeyPrizeId })
    .from(mhGoldenkeyPrize)
    .where(and(
      eq(mhGoldenkeyPrize.goodsId, goodsId),
      eq(mhGoldenkeyPrize.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_goldenkey = 9）
export async function updateGoldenkeyPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_GOLDENKEY)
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
        const stillUsed = await checkGoldenkeyGoodsStillUsed(tx, goodsData.goodsId)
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

// 对齐 GoldenkeyService::prizeDataHandle
export async function prizeDataHandle(
  goldenkeyId: number,
  prizeList: PrizeInput[],
  nowDate: Date,
): Promise<{
  prizeList: Array<PrizeInput & { goldenkey_id: number, probability: number, create_time: Date }>
  singleCost: number
}> {
  if (!prizeList.length) {
    throw new GoldenkeyAdminError('赏品数据不存在')
  }

  const goodsIds = prizeList.map((p) => p.goods_id)
  const goodsList = goodsIds.length
    ? await db.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
    : []
  const goodsListById = new Map(goodsList.map((g) => [g.goodsId, g]))

  let total = 0
  let singleCost = 0
  const out: Array<PrizeInput & { goldenkey_id: number, probability: number, create_time: Date }> = []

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
      goldenkey_id: goldenkeyId,
      create_time: nowDate,
    })
    total += probability
  }

  if (total !== TOTAL_PROBABILITY) {
    throw new GoldenkeyAdminError('概率不为100%')
  }

  return { prizeList: out, singleCost }
}

// 对齐 GoldenkeyService 盈亏：与 boundless 相同，profit_rate 保留 2 位小数
export function calcGoldenkeyProfitFields(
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
    const level = Number(row.level)
    const probability = Number(row.probability)
    if (!Number.isInteger(goodsId) || !Number.isInteger(level) || !Number.isFinite(probability)) return null
    list.push({ goods_id: goodsId, level, probability })
  }
  return list
}

export function parseGoldenkeyList(raw: unknown): GoldenkeyListInput[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const list: GoldenkeyListInput[] = []
  for (const p of raw) {
    const row = p as Record<string, unknown>
    const level = Number(row.level)
    const probability = Number(row.probability)
    const isOpenUpgrade = Number(row.is_open_upgrade)
    const upperLimitFloat = Number(row.upper_limit_float)
    const lowerLimitFloat = Number(row.lower_limit_float)
    if (!Number.isInteger(level) || !Number.isFinite(probability)) return null
    if (!Number.isInteger(isOpenUpgrade) || ![0, 1].includes(isOpenUpgrade)) return null
    if (!Number.isInteger(upperLimitFloat) || upperLimitFloat < 0 || upperLimitFloat > 100) return null
    if (!Number.isInteger(lowerLimitFloat) || lowerLimitFloat < 0 || lowerLimitFloat > 100) return null
    list.push({
      level,
      probability,
      is_open_upgrade: isOpenUpgrade,
      upper_limit_float: upperLimitFloat,
      lower_limit_float: lowerLimitFloat,
    })
  }
  return list
}

export function parseWriteBody(body: Record<string, unknown>): { ok: true, data: GoldenkeyWriteParams } | { ok: false, msg: string } {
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

  const goldenkeyList = parseGoldenkeyList(body.goldenkey_list)
  if (!goldenkeyList) return { ok: false, msg: '钥匙概率列表格式不正确' }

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
      weigh,
      new_user: Number.isInteger(newUser) ? newUser : 0,
      recommend: Number.isInteger(recommend) ? recommend : 0,
      goldenkey_list: goldenkeyList,
      prize_list: prizeList,
    },
  }
}
