import type { BoxItem, BoxMode } from '@/types/home'
import { getStoredToken } from '@/components/auth/login-modal'

// 玩法类型与 tw_user_frontend/src/utils/track.ts 的 PLAY_TYPE 对齐（后端按该值落库）
const PLAY_TYPE_BY_MODE: Record<BoxMode, number> = {
  BOUNDLESS: 1,
  LIMITED: 2,
  STAGES: 5,
  CASING: 6,
  KING: 8,
  TOUCH: 9,
}

export interface PrizeTrackItem {
  play_type: number
  set_id: number
  set_name: string
}

interface TrackBatch {
  prize_set_exposure: PrizeTrackItem[]
  prize_set_click: PrizeTrackItem[]
}

// 与旧版 track.ts 对齐：攒满 30 条或 5 秒后批量上报，队列上限 200 条，失败最多重试 2 次
const FLUSH_SIZE = 30
const FLUSH_DELAY = 5000
const MAX_QUEUE = 200
const MAX_RETRY = 2
const BATCH_URL = '/api/client/track/batch'

// 曝光按会话去重：同一赏套只上报一次（对应旧版 card-box 默认 repeatExpose=false）
const exposureSeen = new Set<string>()
const queue: TrackBatch = { prize_set_exposure: [], prize_set_click: [] }
let flushTimer: ReturnType<typeof setTimeout> | null = null
let flushing = false
let retryCount = 0
let lifecycleInstalled = false

/** 把卡片数据转换为埋点字段；卡片 mode 与玩法类型的映射见 PLAY_TYPE_BY_MODE */
export function toPrizeTrackItem(item: Pick<BoxItem, 'id' | 'mode' | 'name'>): PrizeTrackItem {
  return { play_type: PLAY_TYPE_BY_MODE[item.mode], set_id: item.id, set_name: item.name }
}

function isLoggedIn(): boolean {
  return typeof window !== 'undefined' && Boolean(getStoredToken())
}

function queueSize(): number {
  return queue.prize_set_exposure.length + queue.prize_set_click.length
}

function batchSize(batch: TrackBatch): number {
  return batch.prize_set_exposure.length + batch.prize_set_click.length
}

// 队列溢出时优先丢弃曝光，保留点击（与旧版 DROP_FIRST 顺序一致）
function trimQueue() {
  while (queueSize() > MAX_QUEUE && queue.prize_set_exposure.length)
    queue.prize_set_exposure.shift()
  while (queueSize() > MAX_QUEUE && queue.prize_set_click.length)
    queue.prize_set_click.shift()
}

function scheduleFlush() {
  if (queueSize() >= FLUSH_SIZE) {
    void flushTrack()
    return
  }
  if (flushTimer)
    return
  flushTimer = setTimeout(() => {
    flushTimer = null
    void flushTrack()
  }, FLUSH_DELAY)
}

function takeBatch(): TrackBatch {
  const exposure = queue.prize_set_exposure.splice(0, FLUSH_SIZE)
  const click = queue.prize_set_click.splice(0, FLUSH_SIZE - exposure.length)
  return { prize_set_exposure: exposure, prize_set_click: click }
}

function restoreBatch(batch: TrackBatch) {
  queue.prize_set_exposure.unshift(...batch.prize_set_exposure)
  queue.prize_set_click.unshift(...batch.prize_set_click)
  trimQueue()
}

function retryOrDrop(batch: TrackBatch) {
  retryCount += 1
  if (retryCount <= MAX_RETRY)
    restoreBatch(batch)
}

async function flushTrack() {
  const token = getStoredToken()
  if (flushing || !token)
    return
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }

  const batch = takeBatch()
  if (batchSize(batch) === 0)
    return

  flushing = true
  try {
    const res = await fetch(BATCH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(batch),
      cache: 'no-store',
      keepalive: true,
    })
    const body = await res.json().catch(() => null) as { code?: number } | null
    if (res.ok && body?.code === 0)
      retryCount = 0
    else
      retryOrDrop(batch)
  }
  catch {
    retryOrDrop(batch)
  }
  finally {
    flushing = false
    if (queueSize())
      scheduleFlush()
  }
}

// 页面切到后台时立即上报，避免用户离开时队列丢失
function installLifecycle() {
  if (lifecycleInstalled || typeof document === 'undefined')
    return
  lifecycleInstalled = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden')
      void flushTrack()
  })
}

function enqueue(event: keyof TrackBatch, item: PrizeTrackItem) {
  // 未登录不采集、不上报（后端 batch 接口同样要求登录）
  if (!isLoggedIn())
    return
  installLifecycle()
  queue[event].push(item)
  trimQueue()
  scheduleFlush()
}

/** 赏套曝光：同一会话同一赏套只上报一次 */
export function trackPrizeExposure(item: PrizeTrackItem) {
  if (!isLoggedIn())
    return
  const key = `${item.play_type}:${item.set_id}`
  if (exposureSeen.has(key))
    return
  exposureSeen.add(key)
  enqueue('prize_set_exposure', item)
}

/** 赏套点击：每次点击都上报 */
export function trackPrizeClick(item: PrizeTrackItem) {
  enqueue('prize_set_click', item)
}
