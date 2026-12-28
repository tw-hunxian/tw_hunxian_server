import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoods, mhKingPrize } from '@/db/schema'
import { fenToYuan, percentageToInt } from '@/lib/client/format'

export const KING_NAME = '魔王赏'
export const STATUS_NORMAL = 0
export const STATUS_DELETE = 1
export const IS_RELEASE_HIDE = 0
export const IS_RELEASE_SHOW = 1
export const FROM_KING_ID = 8 // OrderModel::FROM_KING_ID
export const IS_PAY_YES = 1
export const IS_REFUND_NO = 0
export const COMMON_USER = 0
export const PLAY_TYPE_MH_KING = 10 // GoodsModel::GOODS_USE_AREA_KING
export const TOTAL_PROBABILITY = 100000
export const ACTION_STATUS_CLOUD_SEND = 2
export const ACTION_STATUS_UPGRADE = 40
export const SOURCE_POINTS_MALL = 20
export const SOURCE_BOX_ACTIVITY = 14
export const REWARD_TYPE_PERCENTAGE = 1
export const REWARD_TYPE_INTEGRAL = 2

export class KingAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'KingAdminError'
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

export type PrizeInput = { goods_id: number, level: number, probability: number, is_king: number }

export type KingWriteParams = {
  channel: number
  category_id: number
  name: string
  cover_pic: string
  big_pic: string
  price: number // 元整数，入库 yuanToFen
  vip_level: number
  discounts_rate: number
  commission_rate: number
  commission_expire: number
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

// 对齐 GoodsModel::checkGoodsIsUse(KingPrizeModel)
export async function checkKingGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhKingPrize.kingPrizeId })
    .from(mhKingPrize)
    .where(and(
      eq(mhKingPrize.goodsId, goodsId),
      eq(mhKingPrize.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_king = 10）
export async function updateKingPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_KING)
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
        const stillUsed = await checkKingGoodsStillUsed(tx, goodsData.goodsId)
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

// 对齐 KingService::prizeDataHandle（须配置魔王且同等级）
export async function prizeDataHandle(
  kingId: number,
  prizeList: PrizeInput[],
  nowDate: Date,
): Promise<{
  prizeList: Array<PrizeInput & { king_id: number, probability: number, create_time: Date }>
  singleCost: number
}> {
  if (!prizeList.length) {
    throw new KingAdminError('赏品数据不存在')
  }

  const goodsIds = prizeList.map((p) => p.goods_id)
  const goodsList = goodsIds.length
    ? await db.select().from(mhGoods).where(inArray(mhGoods.goodsId, goodsIds))
    : []
  const goodsListById = new Map(goodsList.map((g) => [g.goodsId, g]))

  let total = 0
  let singleCost = 0
  let openKingNum = 0
  let kingLevel: number | '' = ''
  const out: Array<PrizeInput & { king_id: number, probability: number, create_time: Date }> = []

  for (const v of prizeList) {
    if (kingLevel === '' && v.is_king > 0) {
      kingLevel = v.level
    }
    if (kingLevel !== '' && v.is_king > 0 && kingLevel !== v.level) {
      throw new KingAdminError('请勿配置多个魔王等级')
    }
    if (v.is_king > 0) {
      openKingNum += 1
    }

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
      is_king: v.is_king,
      king_id: kingId,
      create_time: nowDate,
    })
    total += probability
  }

  if (openKingNum <= 0) {
    throw new KingAdminError('没有配置魔王')
  }

  if (total !== TOTAL_PROBABILITY) {
    throw new KingAdminError('概率不为100%')
  }

  return { prizeList: out, singleCost }
}

// 对齐 KingService 盈亏：扣佣金；profit_rate 分母为未扣佣金的有效售价
export function calcKingProfitFields(
  priceYuan: number,
  discountsRate: number,
  commissionRate: number,
  singleCost: number,
): { singleCost: number, profit: number, profitRate: number } {
  const cost = Math.round(singleCost * 100) / 100
  if (discountsRate > 0) {
    const base = priceYuan * discountsRate / 10
    const profit = Math.round((base * (1 - commissionRate / 100) - cost) * 100) / 100
    const profitRate = Math.round((profit / base * 100) * 100) / 100
    return { singleCost: cost, profit, profitRate }
  }
  const profit = Math.round((priceYuan * (1 - commissionRate / 100) - cost) * 100) / 100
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
    const isKing = Number(row.is_king)
    if (!Number.isInteger(goodsId) || !Number.isInteger(level) || !Number.isFinite(probability)) return null
    if (!Number.isInteger(isKing)) return null
    list.push({ goods_id: goodsId, level, probability, is_king: isKing })
  }
  return list
}

export function parseWriteBody(body: Record<string, unknown>): { ok: true, data: KingWriteParams } | { ok: false, msg: string } {
  const channel = Number(body.channel)
  const categoryId = Number(body.category_id)
  const name = body.name != null ? String(body.name) : ''
  const coverPic = body.cover_pic != null ? String(body.cover_pic) : ''
  const bigPic = body.big_pic != null ? String(body.big_pic) : ''
  const price = Number(body.price)
  const vipLevel = Number(body.vip_level)
  const discountsRate = Number(body.discounts_rate)
  const commissionRate = Number(body.commission_rate)
  const commissionExpire = Number(body.commission_expire)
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
  if (!Number.isInteger(commissionRate)) return { ok: false, msg: '佣金比例格式不正确' }
  if (!Number.isInteger(commissionExpire)) return { ok: false, msg: '佣金有效期格式不正确' }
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
      commission_rate: commissionRate,
      commission_expire: commissionExpire,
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
