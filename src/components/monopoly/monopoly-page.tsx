'use client'

import type { CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { DicePlayer, type DicePlayerHandle } from '@/components/monopoly/dice-player'
import { ExchangeModal } from '@/components/monopoly/exchange-modal'
import { PrizeDetailModal } from '@/components/monopoly/prize-detail-modal'
import { PrizeOpenModal, type MonopolyPrize } from '@/components/monopoly/prize-open-modal'
import { RecordModal } from '@/components/monopoly/record-modal'
import type { ApiResult } from '@/lib/response'

const r = (n: number) => `calc(${n} * var(--rpx))`
const POINTS_NAME = '積分'
const PLATFORM_COIN = '水晶'

// 与旧 index.vue positionlist 完全一致：[left%, top%, map 图编号]
const POSITION_LIST: Array<[number, number, number]> = [
  [56, 66, 1],
  [67, 60, 5],
  [78, 54, 5],
  [89, 48, 5],
  [89, 34, 4],
  [78, 27, 5],
  [67, 21, 5],
  [56, 15, 5],
  [56, 4, 5],
  [44, -2, 5],
  [33, 4, 5],
  [22, 11, 5],
  [11, 17, 6],
  [22, 24, 5],
  [33, 30, 5],
  [22, 36, 4],
  [11, 42, 5],
  [22, 48, 5],
  [34, 54, 5],
  [45, 60, 2],
]

type MonopolyInfo = {
  monopoly_id: number
  title: string
  introduce: string
  exchange_points: string | number
  start_time: string
  end_time: string
}

type MonopolyGrid = {
  cover_pic?: string
  grid_num: number
  list: Array<{ grid_num: number, num: number, type: number, value: number }>
  type: number | null
}

type InitGame = {
  this_grid: number
  is_game: number
  type: number
  grid_num: number
  final_num?: number
  monopolyNum: number
  pointsNum: string
  integralNum: string
}

type StartGame = {
  game: {
    this_grid: number
    dice_num: number
    monopolyNum: number
    grid_num: number
    final_num?: number
    type: number
    integralNum: number
    pointsNum: string
    boxCoinNum: number
  }
  prize_list: MonopolyPrize[]
}

const DEMO_ICONS = [
  { name: '賞品', icon: '/static/images/monopoly-jl-5.png' },
  { name: '優惠券', icon: '/static/images/monopoly-jl-6.png' },
  { name: POINTS_NAME, icon: '/static/images/monopoly-jl-3.png' },
  { name: PLATFORM_COIN, icon: '/static/images/monopoly-jl-4.png' },
  { name: '免費抽次數', icon: '/static/images/monopoly-jl-8.png' },
  { name: '遊戲次數', icon: '/static/images/monopoly-jl-7.png' },
]

const strokeWhiteOnBlack: CSSProperties = {
  color: '#fff',
  WebkitTextStroke: '1px #000',
  paintOrder: 'stroke fill',
  fontWeight: 600,
}

const pageStyle: CSSProperties = {
  backgroundColor: '#1a1a2e',
  backgroundImage: 'url(/static/images/monopoly-bg.png)', // 覆盖 hx-shell 默认背景
  backgroundSize: 'cover',
  backgroundRepeat: 'no-repeat',
  backgroundPosition: 'center top',
}

function getPosition(index: number): [number, number, number] {
  return POSITION_LIST[index] ?? [0, 0, 1]
}

function subNum(num: number) {
  return Number(num) < 10 ? `0${num}` : `${num}`
}

function parseTimeMs(raw: string) {
  if (!raw) return 0
  // 兼容 YYYY-MM-DD HH:mm:ss 与 ISO
  const normalized = raw.includes('T') ? raw : raw.replace(/-/g, '/')
  const t = new Date(normalized).getTime()
  return Number.isNaN(t) ? 0 : t
}

function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

async function authFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<{ code: number, msg: string, data: T | null }> {
  const token = getStoredToken()
  const headers = new Headers(init?.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const res = await fetch(path, { ...init, headers, cache: 'no-store' })
  return res.json() as Promise<ApiResult<T>>
}

export function MonopolyPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [monopoly, setMonopoly] = useState<MonopolyInfo>({
    monopoly_id: 0,
    title: '',
    introduce: '',
    exchange_points: '0',
    start_time: '',
    end_time: '',
  })
  const [gridList, setGridList] = useState<MonopolyGrid[]>([])
  const [pointsNum, setPointsNum] = useState('0')
  const [monopolyNum, setMonopolyNum] = useState(0)

  const [personShow, setPersonShow] = useState(false)
  const [personJumping, setPersonJumping] = useState(false)
  const [personIndex, setPersonIndex] = useState(0)
  const [jumpKey, setJumpKey] = useState(0) // 每步递增，强制重播跳跃 CSS
  const personIndexRef = useRef(0)
  const isLockRef = useRef(false)
  const initReadyRef = useRef(false) // initGame 完成前禁止开局，避免 current_grid 与库 this_grid 错位

  const [countdownParts, setCountdownParts] = useState({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  })

  const [exchangeOpen, setExchangeOpen] = useState(false)
  const [recordOpen, setRecordOpen] = useState(false)
  const [demoOpen, setDemoOpen] = useState(false)
  const [prizeDetail, setPrizeDetail] = useState({ show: false, monopoly_id: 0, grid_num: 0 })
  const [prizeOpen, setPrizeOpen] = useState<{ show: boolean, prizeList: MonopolyPrize[] }>({
    show: false,
    prizeList: [],
  })
  const [pointsFlyShow, setPointsFlyShow] = useState(false)

  const [diceShow, setDiceShow] = useState(false)
  const [dicePoint, setDicePoint] = useState(1)
  const diceRef = useRef<DicePlayerHandle>(null)
  const diceCallbackRef = useRef<(() => void) | null>(null)

  // 跳跃闭包里读最新 index
  useEffect(() => {
    personIndexRef.current = personIndex
  }, [personIndex])

  function showToast(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }

  function requireAuth(): string | null {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return null
    }
    return token
  }

  // 倒计时：优先显示距开始，否则距结束
  useEffect(() => {
    if (!monopoly.start_time && !monopoly.end_time) return
    const tick = () => {
      const now = Date.now()
      const startMs = parseTimeMs(monopoly.start_time)
      const endMs = parseTimeMs(monopoly.end_time)
      const startDiff = startMs - now
      const endDiff = endMs - now
      const remain = Math.max(0, startDiff > 0 ? startDiff : endDiff)
      const days = Math.floor(remain / 86400000)
      const hours = Math.floor((remain % 86400000) / 3600000)
      const minutes = Math.floor((remain % 3600000) / 60000)
      const seconds = Math.floor((remain % 60000) / 1000)
      setCountdownParts({ days, hours, minutes, seconds })
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [monopoly.start_time, monopoly.end_time])

  async function moveOneStep(direction: number) {
    let next = personIndexRef.current
    if (direction > 0) next++
    else if (direction < 0) next--

    const len = POSITION_LIST.length
    if (next >= len) {
      next = next % len
    }
    else if (next < 0) {
      next = len + (next % len)
      if (next === len) next = 0
    }

    personIndexRef.current = next
    setPersonIndex(next)
    setJumpKey(k => k + 1) // 换 key 重播 jump 动画
    setPersonJumping(true)
    await sleep(500) // 与旧版 moveOneStep 超时一致
    setPersonJumping(false)
  }

  async function jump(step: number) {
    if (step === 0) return
    const direction = step > 0 ? 1 : -1
    const absStep = Math.abs(step)
    for (let i = 0; i < absStep; i++) {
      await moveOneStep(direction)
      await sleep(50) // 步间间隔
    }
  }

  function openPrizeOpen(list: MonopolyPrize[]) {
    setPrizeOpen({ show: true, prizeList: list })
  }

  function stageJumpEnd(res: StartGame) {
    setMonopolyNum(res.game.monopolyNum)
    setPointsNum(res.game.pointsNum)
    if (res.prize_list.length > 0) {
      const first = res.prize_list[0]
      if (first.game_type === 3) {
        // 积分飞入动效，不弹开奖
        setPointsFlyShow(true)
      }
      else if (first.game_type !== 9) {
        // game_type===9 盲盒币跳过开奖弹窗
        openPrizeOpen(res.prize_list)
      }
    }
    isLockRef.current = false
  }

  async function startMonopolyGame(): Promise<StartGame | null> {
    const json = await authFetch<StartGame>('/api/client/monopoly/startGame', {
      method: 'POST',
      body: JSON.stringify({ current_grid: personIndexRef.current + 1 }),
    })
    if (json.code === 400004) {
      setLoginOpen(true)
      isLockRef.current = false
      return null
    }
    if (json.code !== 0 || !json.data) {
      showToast(json.msg || '開始失敗')
      isLockRef.current = false
      return null
    }
    return json.data
  }

  async function executeGameProcess(step: number, type: number) {
    const stepPM = type === 1 ? step : step * -1
    await jump(stepPM)
    const res = await startMonopolyGame()
    if (!res) return
    if (res.game.type === 0) {
      stageJumpEnd(res)
      return
    }
    await executeGameProcess(res.game.final_num || res.game.grid_num, res.game.type)
  }

  function startDice(point: number, callback?: () => void) {
    const safePoint = Math.min(6, Math.max(1, point || 1))
    setDicePoint(safePoint)
    setDiceShow(true)
    diceCallbackRef.current = callback ?? null
    requestAnimationFrame(() => {
      diceRef.current?.play(safePoint)
    })
  }

  function handleDiceFinish() {
    setDiceShow(false)
    const cb = diceCallbackRef.current
    diceCallbackRef.current = null
    cb?.()
  }

  async function handleStartGame() {
    if (!initReadyRef.current) return // 等 init 对齐 this_grid 后再允许掷骰
    if (monopolyNum <= 0) {
      showToast('剩餘數量不足')
      return
    }
    if (isLockRef.current) return
    if (!requireAuth()) return
    isLockRef.current = true
    setPersonShow(true)
    setMonopolyNum(prev => prev - 1) // 乐观减 1；失败必须加回

    const res = await startMonopolyGame()
    if (!res) {
      setMonopolyNum(prev => prev + 1) // 接口失败：回滚前端展示次数（服务端事务内失败也会回滚）
      return
    }

    const steps = res.game.final_num || res.game.dice_num
    startDice(steps, () => {
      void (async () => {
        await jump(steps)
        if (res.game.type === 0) {
          stageJumpEnd(res)
          return
        }
        await executeGameProcess(res.game.final_num || res.game.grid_num, res.game.type)
      })()
    })
  }

  const initMonopolyGame = useCallback(async () => {
    if (!requireAuth()) return
    initReadyRef.current = false
    const json = await authFetch<InitGame>('/api/client/monopoly/initGame', { method: 'POST' })
    if (json.code === 400004) {
      setLoginOpen(true)
      return
    }
    if (json.code !== 0 || !json.data) {
      showToast(json.msg || '初始化失敗')
      return
    }
    const init = json.data
    setMonopolyNum(init.monopolyNum)
    setPointsNum(init.pointsNum)
    // 对齐旧版：this_grid=0 → index=-1（起点 GO），勿用 ||1 抬成第 1 格
    const idx = Number(init.this_grid) - 1
    personIndexRef.current = idx
    setPersonIndex(idx)
    if (idx > 0) setPersonShow(true)
    initReadyRef.current = true

    if (init.type !== 0) {
      isLockRef.current = true
      void executeGameProcess(init.grid_num, init.type)
    }
  }, [])

  const loadLists = useCallback(async () => {
    const json = await authFetch<{ monopoly: MonopolyInfo, grid_list: MonopolyGrid[] }>(
      '/api/client/monopoly/lists',
    )
    if (json.code === 400004) {
      setLoginOpen(true)
      return false
    }
    if (json.code !== 0 || !json.data) {
      showToast(json.msg || '活動未開啟')
      router.back()
      return false
    }
    setMonopoly(json.data.monopoly)
    setGridList(json.data.grid_list || [])
    return true
  }, [router])

  useEffect(() => {
    void (async () => {
      const ok = await loadLists()
      if (ok) await initMonopolyGame()
    })()
  }, [loadLists, initMonopolyGame])

  function openPrize(item: MonopolyGrid) {
    if (!item.type || item.type === 0) return
    setPrizeDetail({
      show: true,
      monopoly_id: monopoly.monopoly_id,
      grid_num: item.grid_num,
    })
  }

  const [left, top] = getPosition(personIndex)
  const personZ = Math.max(0, top) + 3

  const countdownUnits = [
    { val: countdownParts.days, unit: '天' },
    { val: countdownParts.hours, unit: '時' },
    { val: countdownParts.minutes, unit: '分' },
    { val: countdownParts.seconds, unit: '秒' },
  ]

  return (
    <div className="hx-shell" style={pageStyle}>
      <style>{`
        @keyframes hx-mono-jump-show {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes hx-mono-jump {
          0% { transform: translateY(0) scale(1); }
          50% { transform: translateY(-20px) scaleX(1.1) scaleY(0.98); } /* 对齐旧 jumpAnimation */
          100% { transform: translateY(0) scale(1); }
        }
        @keyframes hx-mono-jump-shadow {
          0% { width: 80%; opacity: 0.2; }
          50% { width: 50%; opacity: 0.12; }
          100% { width: 80%; opacity: 0.2; }
        }
        @keyframes hx-mono-map-item {
          0% { opacity: 0; transform: translateY(-999px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes hx-mono-prize-in {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes hx-mono-prize-float {
          0% { transform: translateY(0); }
          50% { transform: translateY(-10px); }
          100% { transform: translateY(0); }
        }
        @keyframes hx-mono-points-fly {
          0% { opacity: 1; transform: translate(250px, 500px); }
          50% { transform: scale(1.6); }
          70% { transform: translate(0, 0) rotate(-5deg) scale(1); }
          75% { transform: translate(0, 0) rotate(5deg); }
          80% { transform: translate(0, 0) rotate(-5deg); }
          85% { opacity: 1; transform: translate(0, 0) rotate(5deg); }
          100% { opacity: 0; transform: translate(0, 0); }
        }
      `}</style>

      {/* 顶栏：返回 + 倒计时 */}
      <div style={{ position: 'fixed', left: 0, top: 0, zIndex: 20, width: '100%' }}>
        <div style={{ width: '100%', height: 'env(safe-area-inset-top)' }} />
        <div
          style={{
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            gap: r(20),
            padding: `${r(20)} ${r(30)} ${r(10)}`,
            minHeight: r(60),
          }}
        >
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              padding: 0,
              cursor: 'pointer',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(4) }}>
              <img
                src="/static/images/touch-back.png"
                alt="返回"
                style={{ width: r(52), height: r(52) }}
              />
            </div>
          </button>

          <div
            style={{
              marginLeft: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: r(4),
              color: '#000',
            }}
          >
            {countdownUnits.map((item, index) => {
              // 与旧 wd-count-down：天数为 0 时不展示「天」段
              if (index === 0 && item.val <= 0) return null
              const chars = subNum(item.val).split('')
              return (
                <div key={item.unit} style={{ display: 'flex', alignItems: 'center', gap: r(4) }}>
                  {chars.map((char, charIndex) => (
                    <div
                      key={`${item.unit}-${charIndex}`}
                      style={{
                        position: 'relative',
                        height: r(56),
                        width: r(45),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <img
                        src="/static/images/monopoly-time-bg.png"
                        alt=""
                        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                      />
                      <span
                        style={{
                          position: 'relative',
                          fontFamily: 'var(--font-outfit)',
                          fontSize: r(24),
                          fontWeight: 700,
                          transform: 'scaleY(1.2)',
                        }}
                      >
                        {char}
                      </span>
                    </div>
                  ))}
                  <span style={{ fontSize: r(18), fontWeight: 700 }}>{item.unit}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div
        className="hx-scroll"
        style={{
          position: 'relative',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          overflow: 'hidden',
          paddingTop: r(120),
          paddingBottom: r(40),
          minHeight: '100%',
        }}
      >
        {/* 积分条 + 演示 + 标题 */}
        <div style={{ zIndex: 10, width: '100%' }}>
          <div
            style={{
              boxSizing: 'border-box',
              display: 'flex',
              justifyContent: 'space-between',
              paddingLeft: r(20),
              paddingRight: r(20),
            }}
          >
            <div
              style={{
                position: 'relative',
                boxSizing: 'border-box',
                height: r(64),
                width: 'fit-content',
                display: 'flex',
                alignItems: 'center',
                borderRadius: 12,
                background: '#FFE957',
                boxShadow: 'inset 0 2px 0 0 #fff',
                border: '1px solid #000',
              }}
            >
              <div style={{ position: 'absolute', height: r(64), width: r(72), left: -1, top: -1 }}>
                <img
                  src="/static/images/vip-points-jf.png"
                  alt=""
                  style={{ width: '100%', height: '100%' }}
                />
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: r(36),
                    height: r(36),
                    transform: 'translate(-50%, -50%)',
                  }}
                >
                  <img
                    src="/static/images/monopoly-jl-3.png"
                    alt=""
                    onAnimationEnd={() => setPointsFlyShow(false)}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      opacity: 0,
                      animation: pointsFlyShow
                        ? 'hx-mono-points-fly 3s cubic-bezier(0.23, 1, 0.32, 1) both'
                        : undefined,
                    }}
                  />
                </div>
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-outfit)',
                  paddingLeft: r(82),
                  paddingRight: r(16),
                  fontSize: r(28),
                  ...strokeWhiteOnBlack,
                  fontWeight: 500,
                }}
              >
                {pointsNum}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDemoOpen(true)}
              style={{
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
              }}
            >
              <img
                src="/static/images/monopoly-more.png"
                alt="說明"
                style={{ width: r(96), height: r(96) }}
              />
            </button>
          </div>
          <img
            src="/static/images/monopoly-title.png"
            alt="大富翁"
            style={{
              display: 'block',
              marginLeft: 'auto',
              marginRight: 'auto',
              height: r(154),
              width: r(400),
            }}
          />
        </div>

        {/* 地图 20 格 */}
        <div style={{ position: 'relative', height: r(574), width: r(750), maxWidth: '100%' }}>
          <div style={{ position: 'absolute', inset: 0, top: 8, zIndex: 0, width: '100%', height: '100%' }}>
            {gridList.map((item, index) => {
              const [l, t, map] = getPosition(index)
              const float = item.type !== 1 && item.type !== 2 && item.type !== 7
              const firstVal = item.list?.[0]?.value
              return (
                <div
                  key={item.grid_num ?? index}
                  style={{
                    position: 'absolute',
                    width: r(160),
                    height: r(160),
                    marginLeft: r(-80),
                    left: `${l}%`,
                    top: `${t}%`,
                    zIndex: Math.max(0, t) + 1,
                    animation: 'hx-mono-map-item 1s cubic-bezier(0.23, 1, 0.32, 1) both',
                    animationDelay: `${index * 0.04}s`,
                  }}
                >
                  <img
                    src={`/static/images/monopoly-map_${map}.png`}
                    alt=""
                    style={{ width: '100%', height: '100%' }}
                  />
                  {index === 0 && personIndex < 0 ? (
                    <img
                      src="/static/images/monopoly-go.png"
                      alt="GO"
                      style={{
                        pointerEvents: 'none',
                        position: 'absolute',
                        left: '60%',
                        zIndex: 999,
                        height: r(172),
                        width: r(166),
                        top: r(-130),
                        transform: 'translateX(-50%)',
                      }}
                    />
                  ) : null}
                  <button
                    type="button"
                    onClick={() => openPrize(item)}
                    style={{
                      appearance: 'none',
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      cursor: item.type && item.type !== 0 ? 'pointer' : 'default',
                      position: 'absolute',
                      left: '50%',
                      top: '50%',
                      display: 'flex',
                      alignItems: 'flex-end',
                      justifyContent: 'center',
                      paddingBottom: r(160),
                      transform: 'translate(-50%, -50%)',
                      animation: 'hx-mono-prize-in 1s cubic-bezier(0.23, 1, 0.32, 1) both',
                      animationDelay: `${index * 0.1}s`,
                    }}
                  >
                    <div
                      style={{
                        animation: float
                          ? 'hx-mono-prize-float 4s linear infinite'
                          : undefined,
                        animationDelay: `${index * 0.1}s`,
                      }}
                    >
                      {item.type === 1 ? (
                        <div
                          style={{
                            marginTop: r(50),
                            display: 'flex',
                            alignItems: 'center',
                            fontSize: r(24),
                            color: '#fff',
                            fontWeight: 700,
                            lineHeight: 1,
                            WebkitTextStroke: '1px #000',
                            paintOrder: 'stroke fill',
                            fontFamily: 'var(--font-outfit)',
                          }}
                        >
                          進
                          <span style={{ color: '#ffc939' }}>{firstVal}</span>
                          步
                        </div>
                      ) : null}
                      {item.type === 2 ? (
                        <div
                          style={{
                            marginTop: r(50),
                            display: 'flex',
                            alignItems: 'center',
                            fontSize: r(24),
                            color: '#fff',
                            fontWeight: 700,
                            lineHeight: 1,
                            WebkitTextStroke: '1px #000',
                            paintOrder: 'stroke fill',
                            fontFamily: 'var(--font-outfit)',
                          }}
                        >
                          退
                          <span style={{ color: '#ffc939' }}>{firstVal}</span>
                          步
                        </div>
                      ) : null}
                      {item.type === 3 ? (
                        <div style={{ position: 'relative', width: r(70), height: r(70) }}>
                          <img
                            src={item.cover_pic || '/static/images/monopoly-jl-3.png'}
                            alt=""
                            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                          />
                          <span
                            style={{
                              position: 'absolute',
                              bottom: 0,
                              left: '50%',
                              transform: 'translateX(-50%)',
                              fontFamily: 'var(--font-outfit)',
                              fontSize: r(24),
                              ...strokeWhiteOnBlack,
                            }}
                          >
                            {firstVal}
                          </span>
                        </div>
                      ) : null}
                      {item.type === 4 ? (
                        <div style={{ position: 'relative', width: r(70), height: r(70) }}>
                          <img
                            src={item.cover_pic || '/static/images/monopoly-jl-4.png'}
                            alt=""
                            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                          />
                          <span
                            style={{
                              position: 'absolute',
                              bottom: 0,
                              left: '50%',
                              transform: 'translateX(-50%)',
                              fontFamily: 'var(--font-outfit)',
                              fontSize: r(24),
                              ...strokeWhiteOnBlack,
                            }}
                          >
                            {firstVal}
                          </span>
                        </div>
                      ) : null}
                      {item.type === 5 ? (
                        <img
                          src={item.cover_pic || '/static/images/monopoly-jl-5.png'}
                          alt=""
                          style={{ width: r(70), height: r(70), objectFit: 'contain' }}
                        />
                      ) : null}
                      {item.type === 6 ? (
                        <div style={{ position: 'relative', width: r(70), height: r(70) }}>
                          <img
                            src={item.cover_pic || '/static/images/monopoly-jl-6.png'}
                            alt=""
                            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                          />
                        </div>
                      ) : null}
                      {item.type === 7 ? (
                        <div
                          style={{
                            marginTop: r(50),
                            display: 'flex',
                            alignItems: 'center',
                            fontSize: r(24),
                            color: '#fff',
                            fontWeight: 700,
                            lineHeight: 1,
                            WebkitTextStroke: '1px #000',
                            paintOrder: 'stroke fill',
                            fontFamily: 'var(--font-outfit)',
                          }}
                        >
                          <span style={{ color: '#ffc939' }}>{firstVal}</span>
                          次
                        </div>
                      ) : null}
                      {item.type === 8 ? (
                        <img
                          src={item.cover_pic || '/static/images/monopoly-jl-8.png'}
                          alt=""
                          style={{ width: r(70), height: r(70), objectFit: 'contain' }}
                        />
                      ) : null}
                    </div>
                  </button>
                </div>
              )
            })}

            {/* 人物：尺寸/位移过渡/阴影对齐旧 .jumpbox + .jump-person */}
            <div
              style={{
                position: 'absolute',
                left: `${left}%`,
                top: `${top - 2}%`,
                zIndex: personZ,
                width: r(100),
                height: r(110),
                marginLeft: r(-50),
                marginTop: r(-50),
                transformOrigin: 'center bottom',
                transition: 'left 0.5s ease-out, top 0.5s ease-out',
                pointerEvents: 'none',
                opacity: 0,
                animation: personShow
                  ? 'hx-mono-jump-show 1.5s cubic-bezier(0.23, 1, 0.32, 1) 2s both'
                  : undefined,
              }}
            >
              <img
                key={jumpKey}
                src="/static/images/monopoly-role.png"
                alt=""
                style={{
                  width: r(100),
                  height: r(100),
                  display: 'block',
                  transformOrigin: 'center bottom',
                  animation: personJumping
                    ? 'hx-mono-jump 0.5s cubic-bezier(0.23, 1, 0.32, 1) both'
                    : undefined,
                }}
              />
              {/* 脚下椭圆阴影，跳跃时收窄 */}
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  bottom: 0,
                  transform: 'translateX(-50%)',
                  width: '80%',
                  height: r(20),
                  background: '#000',
                  borderRadius: '100%',
                  opacity: 0.2,
                  transition: 'all 0.4s ease-out',
                  animation: personJumping
                    ? 'hx-mono-jump-shadow 0.5s cubic-bezier(0.23, 1, 0.32, 1) both'
                    : undefined,
                }}
              />
            </div>
          </div>
        </div>

        {/* 底部操作 */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              position: 'absolute',
              bottom: r(160),
              left: r(10),
              display: 'flex',
              flexDirection: 'column',
              gap: r(20),
            }}
          >
            {monopoly.exchange_points && Number(monopoly.exchange_points) > 0 ? (
              <button
                type="button"
                onClick={() => setExchangeOpen(true)}
                style={{
                  appearance: 'none',
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: r(8),
                }}
              >
                <img
                  src="/static/images/monopoly-exchange.png"
                  alt=""
                  style={{ width: r(88), height: r(88) }}
                />
                <span style={{ fontSize: r(20), ...strokeWhiteOnBlack }}>{POINTS_NAME}兌換</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setRecordOpen(true)}
              style={{
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: r(8),
              }}
            >
              <img
                src="/static/images/touch-record.png"
                alt=""
                style={{ width: r(88), height: r(88) }}
              />
              <span style={{ fontSize: r(20), ...strokeWhiteOnBlack }}>中獎紀錄</span>
            </button>
            <button
              type="button"
              onClick={() => router.push('/vip/points')} // 任务改跳积分小屋，不再弹 category=2
              style={{
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: r(8),
              }}
            >
              <img
                src="/static/images/custom-task.png"
                alt=""
                style={{ width: r(88), height: r(88) }}
              />
              <span style={{ fontSize: r(20), ...strokeWhiteOnBlack }}>任務</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => { void handleStartGame() }}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              padding: 0,
              cursor: 'pointer',
            }}
          >
            <img
              src="/static/images/monopoly-btn.png"
              alt="開始"
              style={{ height: r(236), width: r(300) }}
            />
          </button>
          <div style={{ fontFamily: 'var(--font-outfit)', fontSize: r(24) }}>
            剩餘數量{monopolyNum}
          </div>
        </div>
      </div>

      {/* 骰子遮罩 */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 999,
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'rgba(0,0,0,0.2)',
          transition: 'opacity 0.5s',
          opacity: diceShow ? 1 : 0,
          pointerEvents: diceShow ? 'auto' : 'none',
        }}
      >
        {/* 与旧版一致：骰子铺满遮罩，由图片 aspectFit 决定可视大小 */}
        <DicePlayer ref={diceRef} points={dicePoint} onComplete={handleDiceFinish} />
      </div>

      <ExchangeModal
        open={exchangeOpen}
        pointsNum={pointsNum}
        exchangeRatio={monopoly.exchange_points}
        onClose={() => setExchangeOpen(false)}
        onExchange={() => { void initMonopolyGame() }}
        onToast={showToast}
        onUnauthorized={() => setLoginOpen(true)}
      />
      <RecordModal
        open={recordOpen}
        monopolyId={monopoly.monopoly_id}
        onClose={() => setRecordOpen(false)}
        onUnauthorized={() => setLoginOpen(true)}
      />
      <PrizeDetailModal
        open={prizeDetail.show}
        monopolyId={prizeDetail.monopoly_id}
        gridNum={prizeDetail.grid_num}
        onClose={() => setPrizeDetail(prev => ({ ...prev, show: false }))}
        onUnauthorized={() => setLoginOpen(true)}
      />
      <PrizeOpenModal
        open={prizeOpen.show}
        prizeList={prizeOpen.prizeList}
        onClose={() => setPrizeOpen(prev => ({ ...prev, show: false }))}
      />

      {/* 演示 overlay */}
      {demoOpen ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 980,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: r(50),
          }}
          onClick={() => setDemoOpen(false)}
          role="presentation"
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              position: 'relative',
              height: r(670),
              width: r(700),
              maxWidth: '95vw',
              backgroundImage: 'url(/static/images/monopoly-demo-new.png)',
              backgroundSize: 'cover',
              backgroundRepeat: 'no-repeat',
            }}
          >
            <div
              style={{
                position: 'absolute',
                bottom: r(40),
                left: 0,
                right: 0,
                display: 'grid',
                gridTemplateColumns: 'repeat(6, 1fr)',
                gap: r(20),
                paddingLeft: r(40),
                paddingRight: r(40),
              }}
            >
              {DEMO_ICONS.map(item => (
                <div
                  key={item.name}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: r(10),
                  }}
                >
                  <img
                    src={item.icon}
                    alt=""
                    style={{ width: r(70), height: r(70), objectFit: 'contain' }}
                  />
                  <span style={{ textAlign: 'center', fontSize: r(20), fontWeight: 600 }}>
                    {item.name}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDemoOpen(false)}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              padding: 0,
              cursor: 'pointer',
              position: 'relative',
              height: r(88),
              width: r(319),
            }}
          >
            <img
              src="/static/images/custom-open-btn-again-notext.png"
              alt=""
              style={{ width: '100%', height: '100%', display: 'block' }}
            />
            <span
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingBottom: 4,
                fontSize: r(28),
                color: '#000',
                fontWeight: 600,
              }}
            >
              知道了
            </span>
          </button>
        </div>
      ) : null}

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void (async () => {
            const ok = await loadLists()
            if (ok) await initMonopolyGame()
          })()
        }}
      />

      {toast ? (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            top: '45%',
            transform: 'translate(-50%, -50%)',
            zIndex: 1000,
            maxWidth: '80%',
            padding: `${r(20)} ${r(28)}`,
            borderRadius: r(12),
            background: 'rgba(0,0,0,0.75)',
            color: '#fff',
            fontSize: r(26),
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          {toast}
        </div>
      ) : null}
    </div>
  )
}
