import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoods, mhRoll, mhRollPrize } from '@/db/schema'
import { parseHongKongDatetimeLocal } from '@/lib/common/hong-kong-time'

export const STATUS_NORMAL = 0
export const STATUS_DELETE = 1
export const STATUS_OPEN = 1 // 已开奖
export const STATUS_CLOSE = 0 // 未开奖
export const IS_RELEASE_HIDE = 0
export const IS_RELEASE_SHOW = 1
export const IS_REJECT_AUDIT = 0 // 待审核
export const IS_REJECT_YES = 1 // 驳回
export const IS_REJECT_PASS = 2 // 审核通过
export const IS_HOME_YES = 1
export const IS_HOME_NO = 0
export const ATTR_TYPE_GOODS = 1
export const ATTR_TYPE_COUPON = 2
export const PLAY_TYPE_MH_ROLL = 8 // GoodsModel::GOODS_USE_AREA_ROLL
export const ACTION_STATUS_ROLL = 10 // PrizeBagModel::ACTION_STATUS_ROLL
export const ACTION_STATUS_NORMAL = 0
export const PRIZE_RETURN_BACK = 2 // 驳回时全部退回

export class RollAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RollAdminError'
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

export type PrizeJsonItem = {
  prize_level: number
  attr_type: number
  attr_value: number
  num: number
}

export type RollWriteParams = {
  title: string
  introduce: string
  start_time: string
  end_time: string
  cover_pic: string
  inside_pic: string
  attr_type: number
  attr_value: string
  is_home: number
  data_json: string
  prizes: PrizeJsonItem[]
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// 对齐 RollModel::getHomeRollId
export async function getHomeRollId(tx?: Tx): Promise<number> {
  const q = (tx ?? db)
    .select({ rollId: mhRoll.rollId })
    .from(mhRoll)
    .where(and(
      eq(mhRoll.isHome, IS_HOME_YES),
      eq(mhRoll.isOpen, STATUS_CLOSE),
      eq(mhRoll.isRelease, IS_RELEASE_SHOW),
      eq(mhRoll.isReject, IS_REJECT_PASS),
      eq(mhRoll.status, STATUS_NORMAL),
    ))
    .limit(1)
  const [row] = await q
  return row?.rollId ?? 0
}

// 对齐 GoodsModel::checkRoll
export async function checkRollGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhRollPrize.rollPrizeId })
    .from(mhRollPrize)
    .innerJoin(mhRoll, eq(mhRoll.rollId, mhRollPrize.rollId))
    .where(and(
      eq(mhRoll.isOpen, STATUS_CLOSE),
      eq(mhRoll.isReject, IS_REJECT_PASS),
      eq(mhRoll.status, STATUS_NORMAL),
      eq(mhRollPrize.attrType, ATTR_TYPE_GOODS),
      eq(mhRollPrize.attrValue, goodsId),
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_roll = 8）
export async function updateRollPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_ROLL)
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
        const stillUsed = await checkRollGoodsStillUsed(tx, goodsData.goodsId)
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

export function parseDataJson(raw: unknown): PrizeJsonItem[] | null {
  let parsed: unknown = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!Array.isArray(parsed)) return null
  const list: PrizeJsonItem[] = []
  for (const p of parsed) {
    const row = p as Record<string, unknown>
    const prizeLevel = Number(row.prize_level)
    const attrType = Number(row.attr_type)
    const attrValue = Number(row.attr_value)
    const n = Number(row.num)
    if (!Number.isFinite(prizeLevel) || !Number.isFinite(attrType) || !Number.isFinite(attrValue) || !Number.isFinite(n)) {
      return null
    }
    list.push({
      prize_level: prizeLevel,
      attr_type: attrType,
      attr_value: attrValue,
      num: n,
    })
  }
  return list
}

export function parseWriteBody(
  body: Record<string, unknown>,
  opts?: { requireOfficial?: boolean, checkTimeOrder?: boolean },
): { ok: true, data: RollWriteParams & { roll_id?: number, is_official?: number } } | { ok: false, msg: string } {
  const title = body.title != null ? String(body.title) : ''
  const introduce = body.introduce != null ? String(body.introduce) : ''
  const startTime = body.start_time != null ? String(body.start_time) : ''
  const endTime = body.end_time != null ? String(body.end_time) : ''
  const coverPic = body.cover_pic != null ? String(body.cover_pic) : ''
  const insidePic = body.inside_pic != null ? String(body.inside_pic) : ''
  const attrType = Number(body.attr_type)
  const attrValue = body.attr_value
  const isHome = Number(body.is_home)
  const dataJson = body.data_json != null ? String(body.data_json) : ''

  if (!title) return { ok: false, msg: '标题不能为空' }
  if (!introduce) return { ok: false, msg: '说明不能为空' }
  if (!startTime) return { ok: false, msg: 'start_time 格式错误' }
  if (!endTime) return { ok: false, msg: 'end_time 格式错误' }
  if (!coverPic) return { ok: false, msg: '封面不能为空' }
  if (!insidePic) return { ok: false, msg: 'inside_pic 不能为空' }
  if (!Number.isInteger(attrType)) return { ok: false, msg: '属性类型不能为空' }
  if (attrValue === undefined || attrValue === null || attrValue === '') {
    return { ok: false, msg: '属性值不能为空' }
  }
  if (![0, 1].includes(isHome)) return { ok: false, msg: '是否首页展示格式有误' }
  if (!dataJson) return { ok: false, msg: '奖品不能为空' }

  const prizes = parseDataJson(dataJson)
  if (!prizes) return { ok: false, msg: '失败' } // 对齐 PHP data_json 有误 → catch → error()

  // 仅 addRoll 控制器校验 start >= end；edit 不校验
  if (opts?.checkTimeOrder !== false && startTime >= endTime) {
    return { ok: false, msg: '时间有误，请重新选择' }
  }
  // 入库仍按东八区墙钟解析
  if (!parseHongKongDatetimeLocal(startTime) || !parseHongKongDatetimeLocal(endTime)) {
    return { ok: false, msg: '时间有误，请重新选择' }
  }

  const out: RollWriteParams & { roll_id?: number, is_official?: number } = {
    title,
    introduce,
    start_time: startTime,
    end_time: endTime,
    cover_pic: coverPic,
    inside_pic: insidePic,
    attr_type: attrType,
    attr_value: String(attrValue),
    is_home: isHome,
    data_json: dataJson,
    prizes,
  }

  if (opts?.requireOfficial) {
    if (body.is_official === undefined || body.is_official === null || body.is_official === '') {
      return { ok: false, msg: 'is_official 不能为空' }
    }
    out.is_official = Number(body.is_official)
  }

  // 0 / 空串视为未传（新增抽屉常带 roll_id: 0）
  if (body.roll_id !== undefined && body.roll_id !== null && body.roll_id !== '' && Number(body.roll_id) !== 0) {
    const rollId = Number(body.roll_id)
    if (!Number.isInteger(rollId) || rollId < 1) return { ok: false, msg: 'roll_id 不能为空' }
    out.roll_id = rollId
  }

  return { ok: true, data: out }
}
