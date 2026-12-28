import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoods, mhStagesBarrierPrize } from '@/db/schema'
import { percentageToInt } from '@/lib/client/format'

export const STAGES_NAME = '闯关'
export const STATUS_NORMAL = 0
export const STATUS_DELETE = 1
export const IS_RELEASE_HIDE = 0
export const IS_RELEASE_SHOW = 1
export const FROM_BARRIER_ID = 5 // OrderModel::FROM_BARRIER_ID
export const IS_PAY_YES = 1
export const IS_REFUND_NO = 0
export const COMMON_USER = 0
export const PLAY_TYPE_MH_STAGES = 6 // GoodsModel::GOODS_USE_AREA_STAGES
export const TOTAL_PROBABILITY = 100000
export const ACTION_STATUS_CLOUD_SEND = 2
export const ACTION_STATUS_UPGRADE = 40
export const SOURCE_POINTS_MALL = 20
export const SOURCE_BOX_ACTIVITY = 14
export const REWARD_TYPE_PERCENTAGE = 1
export const REWARD_TYPE_INTEGRAL = 2

export class StagesAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StagesAdminError'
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

export type PrizeInput = {
  goods_id: number
  level: number
  probability: number
  is_pass: number
  stages_barrier_prize_id?: number
}

export type BarrierInput = {
  barrier_num: number
  prize_list: PrizeInput[]
}

export type StagesWriteParams = {
  channel: number
  category_id: number
  name: string
  cover_pic: string
  price: number // 元整数，入库 yuanToFen
  vip_level: number
  hot_value?: number
  tag_text?: string
  tag_color?: string
  tag_bg_color?: string
  weigh: number
  new_user: number
  recommend: number
  barrier_list: BarrierInput[]
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// 对齐 GoodsModel::checkGoodsIsUse(StagesBarrierPrizeModel)
export async function checkStagesGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhStagesBarrierPrize.stagesBarrierPrizeId })
    .from(mhStagesBarrierPrize)
    .where(and(
      eq(mhStagesBarrierPrize.goodsId, goodsId),
      eq(mhStagesBarrierPrize.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_stages = 6）
export async function updateStagesPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_STAGES)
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
        const stillUsed = await checkStagesGoodsStillUsed(tx, goodsData.goodsId)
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

// 对齐 StagesService::validateProbability
export function validateProbability(barrierList: BarrierInput[], isReturnIds = false): number[] {
  const data: number[] = []
  for (const value of barrierList) {
    let childTotal = 0
    for (const item of value.prize_list) {
      if (isReturnIds && item.stages_barrier_prize_id != null) {
        data.push(item.stages_barrier_prize_id)
      }
      childTotal += percentageToInt(item.probability)
    }
    if (childTotal !== TOTAL_PROBABILITY) {
      throw new StagesAdminError(`第${value.barrier_num}关概率不为100%`)
    }
  }
  return data
}

export function parseBarrierList(raw: unknown, requirePrizeId = false): BarrierInput[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const list: BarrierInput[] = []
  for (const b of raw) {
    const row = b as Record<string, unknown>
    const barrierNum = Number(row.barrier_num)
    if (!Number.isInteger(barrierNum) || barrierNum < 1) return null
    if (!Array.isArray(row.prize_list) || row.prize_list.length === 0) return null
    const prizeList: PrizeInput[] = []
    for (const p of row.prize_list) {
      const pr = p as Record<string, unknown>
      const goodsId = Number(pr.goods_id)
      const level = Number(pr.level)
      const probability = Number(pr.probability)
      const isPass = Number(pr.is_pass)
      if (!Number.isInteger(goodsId) || !Number.isInteger(level) || !Number.isFinite(probability)) return null
      if (!Number.isInteger(isPass) || isPass < 0 || isPass > 1) return null
      const prize: PrizeInput = {
        goods_id: goodsId,
        level,
        probability,
        is_pass: isPass,
      }
      if (requirePrizeId) {
        const prizeId = Number(pr.stages_barrier_prize_id)
        if (!Number.isInteger(prizeId) || prizeId < 1) return null
        prize.stages_barrier_prize_id = prizeId
      } else if (pr.stages_barrier_prize_id != null && pr.stages_barrier_prize_id !== '') {
        const prizeId = Number(pr.stages_barrier_prize_id)
        if (Number.isInteger(prizeId) && prizeId > 0) prize.stages_barrier_prize_id = prizeId
      }
      prizeList.push(prize)
    }
    list.push({ barrier_num: barrierNum, prize_list: prizeList })
  }
  return list
}

export function parseWriteBody(
  body: Record<string, unknown>,
  opts?: { requirePrice?: boolean, requirePrizeId?: boolean },
): { ok: true, data: StagesWriteParams } | { ok: false, msg: string } {
  const requirePrice = opts?.requirePrice !== false
  const channel = Number(body.channel)
  const categoryId = Number(body.category_id)
  const name = body.name != null ? String(body.name) : ''
  const coverPic = body.cover_pic != null ? String(body.cover_pic) : ''
  const price = Number(body.price)
  const vipLevel = Number(body.vip_level)
  const weigh = Number(body.weigh)
  const newUser = Number(body.new_user)
  const recommend = Number(body.recommend)

  if (!Number.isInteger(channel)) return { ok: false, msg: '可见平台格式不正确' }
  if (!Number.isInteger(categoryId) || categoryId < 1) return { ok: false, msg: '分类格式不正确' }
  if (!name) return { ok: false, msg: '名称格式不正确' }
  if (!coverPic) return { ok: false, msg: '封面格式不正确' }
  if (requirePrice && !Number.isInteger(price)) return { ok: false, msg: '售价格式不正确' }
  if (!Number.isInteger(vipLevel)) return { ok: false, msg: 'VIP等级格式不正确' }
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

  const barrierList = parseBarrierList(body.barrier_list, opts?.requirePrizeId === true)
  if (!barrierList) return { ok: false, msg: '关卡列表格式不正确' }

  return {
    ok: true,
    data: {
      channel,
      category_id: categoryId,
      name,
      cover_pic: coverPic,
      price: Number.isInteger(price) ? price : Number(body.price ?? 0),
      vip_level: vipLevel,
      hot_value: body.hot_value != null && body.hot_value !== '' ? Number(body.hot_value) : 0,
      tag_text: body.tag_text != null ? String(body.tag_text) : '',
      tag_color: body.tag_color != null ? String(body.tag_color) : '',
      tag_bg_color: body.tag_bg_color != null ? String(body.tag_bg_color) : '',
      weigh,
      new_user: Number.isInteger(newUser) ? newUser : 0,
      recommend: Number.isInteger(recommend) ? recommend : 0,
      barrier_list: barrierList,
    },
  }
}
