import 'server-only'
import { getHongKongDateString } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const MAX_BATCH = 50
const TIME_DRIFT_SECONDS = 600
const TTL_SECONDS = 604800 // 7 天，与 OverviewRedis::TTL_SECONDS 一致

const EVENT_WHITELIST = new Set([
  'dau_enter',
  'prize_set_exposure',
  'prize_set_click',
  'draw_button_click',
  'roll_room_exposure',
  'roll_room_enter',
  'diy_set_click',
])

const NEED_POOL_ID_EVENTS = new Set(['prize_set_exposure', 'prize_set_click']) // 赏套曝光/点击必须带 set_id
const EVENTS_SKIP_POOL_DAILY = new Set(['dau_enter', 'roll_room_enter', 'diy_set_click']) // 只写 UV/启动，不写 PV/名称

interface FlatItem {
  eventKey: string
  item: Record<string, unknown> | null
  launch?: number
}

interface AggRow {
  play_type: number
  uid: number
  set_id: number
  set_name: string
  launch?: number
}

function parseDauEnterLaunchCount(item: unknown): number | null {
  let n: number | null = null
  if (typeof item === 'number' && Number.isInteger(item)) {
    n = item
  }
  else if (typeof item === 'string' && /^[1-9]\d*$/.test(item)) {
    n = Number(item)
  }
  if (n === null || n < 1 || n > MAX_BATCH) return null
  return n
}

function flattenPayload(payload: Record<string, unknown>): FlatItem[] {
  const items: FlatItem[] = []
  for (const [eventKey, list] of Object.entries(payload)) {
    if (!eventKey || eventKey === 'time' || !Array.isArray(list)) continue
    if (!EVENT_WHITELIST.has(eventKey)) continue

    for (const item of list) {
      if (eventKey === 'dau_enter') {
        const launch = parseDauEnterLaunchCount(item)
        if (launch !== null) {
          items.push({ eventKey, item: null, launch })
          continue
        }
      }
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        items.push({ eventKey, item: item as Record<string, unknown> })
      }
    }
  }
  return items
}

async function aggregateDayEvents(date: string, eventsByName: Record<string, AggRow[]>) {
  const redis = getRedis()
  const launchIncr = new Map<number, number>()

  for (const [eventName, rows] of Object.entries(eventsByName)) {
    if (!eventName || eventName === 'time' || rows.length === 0) continue

    const uvFields = new Set<string>()
    const pvIncr = new Map<string, number>()
    const names = new Map<string, string>()
    const skipPv = EVENTS_SKIP_POOL_DAILY.has(eventName)

    for (const row of rows) {
      if (row.uid <= 0) continue
      const field = `${row.play_type}:${row.uid}:${row.set_id}`
      uvFields.add(field)

      if (eventName === 'dau_enter') {
        const add = row.launch !== undefined ? row.launch : 1
        if (add > 0) launchIncr.set(row.uid, (launchIncr.get(row.uid) ?? 0) + add)
      }

      if (skipPv) continue
      pvIncr.set(field, (pvIncr.get(field) ?? 0) + 1)
      if (row.set_name && !names.has(field)) {
        names.set(field, row.set_name) // 同维已有非空名不覆盖
      }
    }

    if (uvFields.size === 0) continue

    const uvKey = buildRedisKey(`ov:uv:${eventName}_${date}`)
    const pipeline = redis.pipeline()
    for (const field of uvFields) pipeline.hset(uvKey, field, '1')
    pipeline.expire(uvKey, TTL_SECONDS)

    if (!skipPv && pvIncr.size > 0) {
      const pvKey = buildRedisKey(`ov:pv:${eventName}_${date}`)
      for (const [field, n] of pvIncr) pipeline.hincrby(pvKey, field, n)
      pipeline.expire(pvKey, TTL_SECONDS)
    }
    await pipeline.exec()

    if (!skipPv && names.size > 0) {
      const nameKey = buildRedisKey(`ov:name:${eventName}_${date}`)
      for (const [field, name] of names) {
        const existing = await redis.hget(nameKey, field)
        if (!existing) await redis.hset(nameKey, field, name) // 仅补空，避免并发冲掉已有名
      }
      await redis.expire(nameKey, TTL_SECONDS)
    }
  }

  if (launchIncr.size > 0) {
    const launchKey = buildRedisKey(`ov:launch_${date}`)
    const pipeline = redis.pipeline()
    for (const [uid, n] of launchIncr) pipeline.hincrby(launchKey, String(uid), n)
    pipeline.expire(launchKey, TTL_SECONDS)
    await pipeline.exec()
  }
}

export async function batchTrack(payload: Record<string, unknown>, uid: number): Promise<{ ok: true, accepted: number } | { ok: false, msg: string }> {
  if (uid <= 0) return { ok: false, msg: '未登入不能上報' }

  const items = flattenPayload(payload)
  if (items.length === 0) return { ok: false, msg: '請上報至少一個有效事件' }
  if (items.length > MAX_BATCH) return { ok: false, msg: `單次最多上報${MAX_BATCH}條` }

  const nowMs = Date.now()
  const nowSec = Math.floor(nowMs / 1000)
  const todayStr = getHongKongDateString(nowMs)
  let accepted = 0
  const byDate: Record<string, Record<string, AggRow[]>> = {}

  for (const row of items) {
    if (row.eventKey === 'dau_enter' && row.launch !== undefined) {
      byDate[todayStr] ??= {}
      byDate[todayStr][row.eventKey] ??= []
      byDate[todayStr][row.eventKey].push({
        play_type: 0,
        uid,
        set_id: 0,
        set_name: '',
        launch: row.launch,
      })
      accepted++
      continue
    }

    const item = row.item ?? {}
    const playType = Number(item.play_type ?? 0) || 0
    const poolId = Number(item.set_id ?? item.pool_id ?? 0) || 0
    if (NEED_POOL_ID_EVENTS.has(row.eventKey) && poolId <= 0) continue

    let eventSec = nowSec
    if (typeof item.event_time === 'string' && item.event_time.trim() !== '') {
      const parsedMs = Date.parse(item.event_time)
      if (Number.isNaN(parsedMs)) continue
      eventSec = Math.floor(parsedMs / 1000)
    }
    if (Math.abs(eventSec - nowSec) > TIME_DRIFT_SECONDS) continue

    const dateStr = getHongKongDateString(eventSec * 1000)
    byDate[dateStr] ??= {}
    byDate[dateStr][row.eventKey] ??= []
    byDate[dateStr][row.eventKey].push({
      play_type: playType,
      uid,
      set_id: poolId,
      set_name: String(item.set_name ?? ''),
    })
    accepted++
  }

  if (accepted === 0) return { ok: false, msg: '沒有可寫入的事件' }

  try {
    for (const [date, eventsByName] of Object.entries(byDate)) {
      await aggregateDayEvents(date, eventsByName)
    }
  }
  catch {
    return { ok: false, msg: '上報失敗，請稍後重試' }
  }

  return { ok: true, accepted }
}

interface GoodsClickRow {
  play_type: number
  pool_id: number
  uid: number
  number: number
}

export async function reportGoodsClick(list: unknown[], uid: number): Promise<{ ok: true } | { ok: false, msg: string }> {
  if (uid <= 0) return { ok: false, msg: '未登入不能上報' }
  if (list.length > MAX_BATCH) return { ok: false, msg: `單次最多上報${MAX_BATCH}條` }

  const incMap = new Map<string, number>()
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const item = raw as Record<string, unknown>
    const playType = Number(item.play_type ?? 0)
    const poolId = Number(item.pool_id ?? 0)
    if (!Number.isInteger(playType) || !Number.isInteger(poolId) || playType <= 0 || poolId <= 0) continue
    const dim = `${playType}:${poolId}`
    incMap.set(dim, (incMap.get(dim) ?? 0) + 1)
  }
  if (incMap.size === 0) return { ok: false, msg: '沒有可寫入的點擊' }

  const dataKey = buildRedisKey(`goods_click_${getHongKongDateString()}`)
  const redis = getRedis()

  try {
    const raw = await redis.get(dataKey)
    let rows: GoodsClickRow[] = []
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) rows = parsed as GoodsClickRow[]
    }

    const index = new Map<string, number>()
    rows.forEach((row, i) => {
      if (row && typeof row === 'object') {
        index.set(`${Number(row.play_type ?? 0)}:${Number(row.pool_id ?? 0)}:${Number(row.uid ?? 0)}`, i)
      }
    })

    for (const [dim, inc] of incMap) {
      const [playType, poolId] = dim.split(':').map(Number)
      const k = `${playType}:${poolId}:${uid}`
      const existingIdx = index.get(k)
      if (existingIdx !== undefined) {
        rows[existingIdx].number = Number(rows[existingIdx].number ?? 0) + inc
      }
      else {
        index.set(k, rows.length)
        rows.push({ play_type: playType, pool_id: poolId, uid, number: inc })
      }
    }

    await redis.set(dataKey, JSON.stringify(rows), 'EX', TTL_SECONDS)
  }
  catch {
    return { ok: false, msg: '上報失敗，請稍後重試' }
  }

  return { ok: true }
}
