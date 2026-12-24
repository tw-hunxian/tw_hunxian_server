'use client'

import type { CSSProperties } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import {
  LimitedPreviewModal,
  type PayOrderDetail,
} from '@/components/pay/preview-modal'
import { RechargeModal } from '@/components/pay/recharge-modal'
import { OpenAnimation } from '@/components/play/open-animation'
import { TouchPrizeListModal, type TouchPrizeItem } from '@/components/touch/prize-list-modal'
import { TouchPrizeRecordModal } from '@/components/touch/prize-record-modal'
import { SelectWishDigit, type TouchWishItem } from '@/components/touch/select-wish-digit'
import { TouchSpecialAnimation } from '@/components/touch/special-animation'
import { WelfareTask } from '@/components/welfare/welfare-task'
import type { ApiResult } from '@/lib/response'
import styles from './touch.module.css'

const r = (value: number) => `calc(${value} * var(--rpx))`
const DETAIL_BACK_KEY = 'hx:detail-back'

function handleDetailBack(router: { back: () => void, replace: (href: string) => void }) {
  if (sessionStorage.getItem(DETAIL_BACK_KEY) === '1') {
    sessionStorage.removeItem(DETAIL_BACK_KEY)
    router.back()
    return
  }
  router.replace('/')
}

type GridItem = {
  sort_num: number
  touch_game_id: number
  touch_game_record_id: number
  touch_icon: string
  touch_num: number
  left?: number
  top?: number
  width?: number
  height?: number
  moveBagX?: number
  moveBagY?: number
  movePondX?: number
  movePondY?: number
  isClick?: boolean
  pull?: boolean
  nopick?: boolean
  key?: number
}

type DigitItem = {
  touch_num: number
  icon: string
  left?: string
  top?: string
  transform?: string
}

type TouchDetail = {
  box: {
    touch_id: number
    name: string
    cover_pic: string
    big_pic: string
    price: number
    discounts_rate: number
    free_lottery_num: number
    hot_value: number
  }
  pay_price: { single_price: number, dis_single_price: number }
  prize_list: TouchPrizeItem[]
  touch_wish_list: TouchWishItem[]
  touch_digit: DigitItem[]
  not_finished_game: {
    touch_game_id?: number
    order_id?: number
    wish_digit?: number
    touch_id?: number
    icon?: string
  } | Record<string, never>
}

type GamePackage = {
  card_num: number
  game_progress: number
  grid_list: Array<{
    touch_game_record_id: number
    touch_game_id: number
    touch_num: number
    touch_icon: string
    sort_num: number
  }>
  touch_game_id: number
  touch_num: number
  touch_prize: Record<string, unknown>
}

type PackCard = { left: string, top: string, transform: string }

async function fetchApi<T>(path: string, withAuth = false, init?: RequestInit): Promise<{ ok: boolean, unauthorized: boolean, data: T | null, msg: string }> {
  const headers: HeadersInit = { ...(init?.headers ?? {}) }
  if (withAuth) {
    const token = getStoredToken()
    if (token) (headers as Record<string, string>).Authorization = `Bearer ${token}`
  }
  if (init?.body) (headers as Record<string, string>)['Content-Type'] = 'application/json'
  try {
    const res = await fetch(path, { ...init, headers, cache: 'no-store' })
    if (res.status === 401) return { ok: false, unauthorized: true, data: null, msg: '請先登入' }
    const json = (await res.json()) as ApiResult<T>
    if (json.code !== 0) return { ok: false, unauthorized: false, data: null, msg: json.msg || '請求失敗' }
    return { ok: true, unauthorized: false, data: json.data, msg: json.msg }
  }
  catch {
    return { ok: false, unauthorized: false, data: null, msg: '網絡異常' }
  }
}

function isEmptyObj(v: unknown): boolean {
  if (!v || typeof v !== 'object') return true
  return Object.keys(v as object).length === 0
}

function randomPosition(): PackCard {
  // 容器 150×152 rpx、卡 60 rpx；用 CSS calc 像素近似：--rpx = 100vw/750
  const rpx = typeof window !== 'undefined' ? window.innerWidth / 750 : 0.5
  const containerWidth = 150 * rpx
  const containerHeight = 152 * rpx
  const cardWidth = 60 * rpx
  const top = Math.floor(Math.random() * Math.max(1, containerHeight - cardWidth))
  const left = Math.floor(Math.random() * Math.max(1, containerWidth - cardWidth))
  const angle = Math.floor(Math.random() * 70) - 35
  return { top: `${top}px`, left: `${left}px`, transform: `rotate(${angle}deg)` }
}

function emptyGamePackage(): GamePackage {
  return {
    card_num: 0,
    game_progress: 0,
    grid_list: [],
    touch_game_id: 0,
    touch_num: 0,
    touch_prize: {},
  }
}

function StrokeLabel({ text }: { text: string }) {
  return (
    <span
      className={styles.strokeText}
      style={{ fontSize: r(20), fontWeight: 600, whiteSpace: 'nowrap' }}
    >
      {text}
    </span>
  )
}

function TouchPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const touchId = Number(searchParams.get('box_id') || searchParams.get('touch_id') || 0)

  const [toast, setToast] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [detail, setDetail] = useState<TouchDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [orderId, setOrderId] = useState(0)
  const [playGame, setPlayGame] = useState(false)
  const [dealCardLock, setDealCardLock] = useState(false)
  const [gameArea, setGameArea] = useState<GridItem[]>([])
  const [unOpenCardList, setUnOpenCardList] = useState<PackCard[]>([])
  const [gamePackage, setGamePackage] = useState<GamePackage>(emptyGamePackage)
  const [wishShow, setWishShow] = useState(false)
  const [wishList, setWishList] = useState<TouchWishItem[]>([])
  const [wishSelect, setWishSelect] = useState<TouchWishItem | null>(null)
  const [wishFly, setWishFly] = useState(false)
  const [prizeListOpen, setPrizeListOpen] = useState(false)
  const [prizeRecordOpen, setPrizeRecordOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [rulesHtml, setRulesHtml] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [rechargeOpen, setRechargeOpen] = useState(false)
  const [lotteryOpen, setLotteryOpen] = useState(false)
  const [lotteryPrize, setLotteryPrize] = useState<PayOrderDetail | null>(null)
  const [specialOpen, setSpecialOpen] = useState(false)
  const [dispelFx, setDispelFx] = useState<{ key: number, left: string, top: string }>({ key: 0, left: '0', top: '0' })

  const clickRecordRef = useRef<GridItem[]>([])
  const clickLockRef = useRef(false)
  const noPickTimerRef = useRef<number | null>(null)
  const gameBoxRef = useRef<HTMLDivElement>(null)
  const cardPondRef = useRef<HTMLDivElement>(null)
  const cardBagRef = useRef<HTMLDivElement>(null)
  const cardBoxRefs = useRef<Array<HTMLDivElement | null>>([])
  const gameProgressPrev = useRef(0)
  const unOpenRef = useRef<PackCard[]>([])
  const gameAreaRef = useRef<GridItem[]>([])
  const wishSelectRef = useRef<TouchWishItem | null>(null)
  const orderIdRef = useRef(0)

  useEffect(() => { unOpenRef.current = unOpenCardList }, [unOpenCardList])
  useEffect(() => { gameAreaRef.current = gameArea }, [gameArea])
  useEffect(() => { wishSelectRef.current = wishSelect }, [wishSelect])
  useEffect(() => { orderIdRef.current = orderId }, [orderId])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(''), 1800)
  }, [])

  const measureLayout = useCallback(() => {
    const box = gameBoxRef.current?.getBoundingClientRect()
    const pond = cardPondRef.current?.getBoundingClientRect()
    const bag = cardBagRef.current?.getBoundingClientRect()
    if (!box) return
    setGameArea((prev) => {
      const next = prev.map((item, index) => {
        const el = cardBoxRefs.current[index]
        if (!el) return item
        const rect = el.getBoundingClientRect()
        return {
          ...item,
          left: rect.left - box.left,
          top: rect.top - box.top,
          width: rect.width,
          height: rect.height,
          moveBagX: bag ? bag.left - rect.left : 0,
          moveBagY: bag ? bag.top - rect.top : 0,
          movePondX: pond ? pond.left - rect.left : 0,
          movePondY: pond ? pond.top - rect.top : 0,
        }
      })
      gameAreaRef.current = next
      return next
    })
  }, [])

  const initGameArea = useCallback(() => {
    clickLockRef.current = false
    clickRecordRef.current = []
    setDealCardLock(true)
    setDetail(null)
    setUnOpenCardList([])
    setPlayGame(false)
    setGamePackage(emptyGamePackage())
    gameProgressPrev.current = 0
    setWishShow(false)
    setWishList([])
    setWishSelect(null)
    setWishFly(false)
    setDispelFx({ key: 0, left: '0', top: '0' })
    const slots: GridItem[] = []
    for (let i = 0; i < 9; i++) {
      slots.push({
        sort_num: i + 1,
        touch_game_id: 0,
        touch_game_record_id: 0,
        touch_icon: '',
        touch_num: 0,
      })
    }
    setGameArea(slots)
    window.setTimeout(() => {
      measureLayout()
      setDealCardLock(false)
    }, 50)
  }, [measureLayout])

  const getWishDigit = useCallback(async (oid: number) => {
    const res = await fetchApi<TouchWishItem[]>(`/api/client/touch/wishDigit?order_id=${oid}`, true)
    if (res.unauthorized) {
      setLoginOpen(true)
      return
    }
    if (!res.ok) {
      showToast(res.msg)
      return
    }
    setWishList(res.data ?? [])
    setWishShow(true)
    setPlayGame(true)
  }, [showToast])

  const loadDetail = useCallback(async () => {
    if (touchId < 1) {
      setErrorMsg('參數錯誤')
      setLoading(false)
      return
    }
    const res = await fetchApi<TouchDetail>(`/api/client/touch/detail?touch_id=${touchId}`, true)
    if (!res.ok || !res.data) {
      setErrorMsg(res.msg || '加載失敗')
      setLoading(false)
      return
    }
    const data = res.data
    setDetail(data)
    setLoading(false)
    const unfinished = data.not_finished_game
    if (!isEmptyObj(unfinished) && unfinished && 'order_id' in unfinished) {
      setOrderId(Number(unfinished.order_id ?? 0))
      setPlayGame(true)
      if (Number(unfinished.wish_digit ?? 0) > 0) {
        // 已许愿：展示飞入动画后 initGame 恢复棋盘（对齐旧 v-if select.icon → animationend）
        setWishSelect({
          wish_digit: Number(unfinished.wish_digit),
          icon: String(unfinished.icon ?? ''),
        })
        setWishFly(true)
      }
      else {
        void getWishDigit(Number(unfinished.order_id ?? 0))
      }
      if (data.touch_digit?.length) {
        data.touch_digit = data.touch_digit.map((item) => {
          const pos = randomPosition()
          return { ...item, ...pos }
        })
        setDetail({ ...data })
      }
    }
    else {
      setPlayGame(false)
    }
  }, [touchId, getWishDigit])

  useEffect(() => {
    if (touchId < 1) {
      setErrorMsg('參數錯誤')
      setLoading(false)
      return
    }
    initGameArea()
    void loadDetail()
  }, [touchId, initGameArea, loadDetail])

  function dealCardToPack(num: number): Promise<void> {
    if (num <= 0) return Promise.resolve()
    const current = unOpenRef.current
    if (num === current.length) return Promise.resolve()
    let addNum = 0
    let base = current
    if (num > current.length) {
      addNum = num - current.length
    }
    else {
      base = []
      addNum = num
      setUnOpenCardList([])
      unOpenRef.current = []
    }
    const list: PackCard[] = []
    for (let i = 0; i < addNum; i++) list.push(randomPosition())
    return Promise.all(
      list.map((item, index) => new Promise<void>((resolve) => {
        window.setTimeout(() => {
          setUnOpenCardList((prev) => {
            const next = [...prev, item]
            unOpenRef.current = next
            return next
          })
          resolve()
        }, index * 300)
      })),
    ).then(() => undefined)
  }

  function dealCard(list: GamePackage['grid_list']): Promise<void> {
    if (list.length === 0) return Promise.resolve()
    return Promise.all(
      list.map((item, index) => new Promise<void>((resolve) => {
        window.setTimeout(() => {
          setGameArea((prev) => {
            const next = prev.map((slot) => {
              if (slot.sort_num !== item.sort_num) return slot
              return {
                ...slot,
                ...item,
                pull: false,
              }
            })
            gameAreaRef.current = next
            return next
          })
          setUnOpenCardList((prev) => {
            const next = prev.slice(0, -1)
            unOpenRef.current = next
            return next
          })
          resolve()
        }, index * 300)
      })),
    ).then(() => undefined)
  }

  const initGameApi = useCallback(async () => {
    const select = wishSelectRef.current
    const oid = orderIdRef.current
    if (!select || oid < 1) return
    const res = await fetchApi<GamePackage>('/api/client/touch/initGame', true, {
      method: 'POST',
      body: JSON.stringify({ order_id: oid, wish_digit: select.wish_digit }),
    })
    if (res.unauthorized) {
      setLoginOpen(true)
      return
    }
    if (!res.ok || !res.data) {
      showToast(res.msg || '初始化失敗')
      return
    }
    setGamePackage(res.data)
    try {
      setDealCardLock(true)
      await dealCard(res.data.grid_list)
      await dealCardToPack(res.data.card_num)
    }
    finally {
      setDealCardLock(false)
    }
  }, [showToast])

  function handleSelectWishDigit(item: TouchWishItem) {
    setWishSelect(item)
    setWishShow(false)
    setWishFly(true)
  }

  async function touchDispel(a: GridItem, b: GridItem) {
    try {
      const res = await fetchApi<{
        touch_game_id: number
        game_progress: number
        touch_num: number
        card_num: number
        touch_prize: Record<string, unknown>
      }>('/api/client/touch/dispel', true, {
        method: 'POST',
        body: JSON.stringify({
          a_id: a.touch_game_record_id,
          b_id: b.touch_game_record_id,
        }),
      })
      if (!res.ok || !res.data) {
        showToast(res.msg || '消除失敗')
        return
      }
      const ids = [a.touch_game_record_id, b.touch_game_record_id]
      setGameArea((prev) => {
        const next = prev.map((item) => {
          if (!ids.includes(item.touch_game_record_id)) return item
          return { ...item, pull: true, touch_game_record_id: 0 }
        })
        gameAreaRef.current = next
        return next
      })
      const ax = Number(a.left ?? 0)
      const ay = Number(a.top ?? 0)
      const aw = Number(a.width ?? 0)
      const ah = Number(a.height ?? 0)
      const bx = Number(b.left ?? 0)
      const by = Number(b.top ?? 0)
      const bw = Number(b.width ?? 0)
      const bh = Number(b.height ?? 0)
      const centerX = (ax + aw / 2 + bx + bw / 2) / 2
      const centerY = (ay + ah / 2 + by + bh / 2) / 2
      const half = (150 * (window.innerWidth / 750)) / 2
      setDispelFx({
        key: Date.now(),
        left: `${centerX - half}px`,
        top: `${centerY - half}px`,
      })
      const pos = randomPosition()
      setDetail((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          touch_digit: [
            ...prev.touch_digit,
            { icon: a.touch_icon, touch_num: res.data!.touch_num, ...pos },
          ],
        }
      })
      await dealCardToPack(res.data.card_num)
      setGamePackage(prev => ({ ...prev, ...res.data! }))
    }
    finally {
      clickLockRef.current = false
      clickRecordRef.current = []
      setGameArea(prev => prev.map(i => ({ ...i, isClick: false })))
    }
  }

  function handleClickCard(item: GridItem) {
    if (clickLockRef.current || !item.touch_game_record_id) return
    const record = clickRecordRef.current
    const already = record.some(i => i.touch_game_record_id === item.touch_game_record_id)
    setGameArea(prev => prev.map(i => (
      i.touch_game_record_id === item.touch_game_record_id ? { ...i, isClick: true } : i
    )))
    if (already || record.length === 2) {
      clickRecordRef.current = []
      setGameArea(prev => prev.map(i => ({ ...i, isClick: false })))
      return
    }
    const nextRecord = [...record, item]
    clickRecordRef.current = nextRecord
    if (nextRecord.length === 2) {
      const [a, b] = nextRecord
      if (a.touch_num === b.touch_num) {
        clickLockRef.current = true
        void touchDispel(a, b)
      }
      else {
        if (noPickTimerRef.current) window.clearTimeout(noPickTimerRef.current)
        setGameArea(prev => prev.map((i) => {
          if (
            i.touch_game_record_id === a.touch_game_record_id
            || i.touch_game_record_id === b.touch_game_record_id
          ) {
            return { ...i, key: Date.now(), nopick: true }
          }
          return i
        }))
        noPickTimerRef.current = window.setTimeout(() => {
          setGameArea(prev => prev.map(i => ({ ...i, nopick: false, isClick: false })))
        }, 800)
        clickRecordRef.current = []
      }
    }
  }

  async function openPack() {
    if (dealCardLock || clickLockRef.current) return
    if (gamePackage.card_num === 0) {
      showToast('沒有更多卡包')
      return
    }
    if (gameAreaRef.current.filter(item => !item.touch_game_record_id).length === 0) {
      showToast('沒有放置位置')
      return
    }
    try {
      setDealCardLock(true)
      const res = await fetchApi<GamePackage>('/api/client/touch/drawCards', true, {
        method: 'POST',
        body: JSON.stringify({ touch_game_id: gamePackage.touch_game_id }),
      })
      if (res.unauthorized) {
        setLoginOpen(true)
        return
      }
      if (!res.ok || !res.data) {
        showToast(res.msg || '拆包失敗')
        return
      }
      await dealCard(res.data.grid_list)
      await dealCardToPack(res.data.card_num)
      setGamePackage(res.data)
    }
    finally {
      setDealCardLock(false)
    }
  }

  function handleGameOver(pkg: GamePackage) {
    setDealCardLock(true)
    clickLockRef.current = true
    const prize = {
      ...(pkg.touch_prize as object),
      level: 0,
      cover_pic: String((pkg.touch_prize as { cover_pic?: string }).cover_pic || ''),
      name: String((pkg.touch_prize as { name?: string }).name || ''),
      level_name: '',
      price: Number((pkg.touch_prize as { price?: number }).price || 0),
      cost_price: Number((pkg.touch_prize as { cost_price?: number }).cost_price || 0),
      recovery_price: Number((pkg.touch_prize as { recovery_price?: number }).recovery_price || 0),
      animation_url: '',
    }
    setLotteryPrize({
      list: [prize],
      first: { name: prize.name, level: 0, animation_url: '' },
    })
    const specialNum = [0, 1, 9, 10]
    window.setTimeout(() => {
      if (specialNum.includes(pkg.touch_num)) setSpecialOpen(true)
      else setLotteryOpen(true)
    }, 1800)
  }

  useEffect(() => {
    const prev = gameProgressPrev.current
    const next = gamePackage.game_progress
    if (next === 1 && prev === 0) handleGameOver(gamePackage)
    gameProgressPrev.current = next
  }, [gamePackage])

  function startGame() {
    if (!getStoredToken()) {
      showToast('登錄之後才能開始游戲~')
      setLoginOpen(true)
      return
    }
    setPreviewOpen(true)
  }

  async function openRules() {
    setRulesOpen(true)
    if (rulesHtml) return
    try {
      const res = await fetch('/api/client/global/articleDetail?article_id=17', { cache: 'no-store' })
      const json = (await res.json()) as ApiResult<{ content: string }>
      if (json.code === 0 && json.data) setRulesHtml(json.data.content || '')
    }
    catch {
      // ignore
    }
  }

  // 覆盖 hx-shell 默认首页底图；对齐旧 min-h-full + bg-[size:100%_100%]
  const pageStyle: CSSProperties = {
    backgroundColor: 'transparent',
    backgroundImage: 'url(/static/images/touch-bg.png)',
    backgroundSize: '100% 100%',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
  }

  if (loading) {
    return (
      <div className="hx-shell" style={{ ...pageStyle, alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
        載入中…
      </div>
    )
  }

  if (errorMsg && !detail) {
    return (
      <div className="hx-shell" style={{ ...pageStyle, padding: r(40), color: '#fff' }}>
        <button type="button" onClick={() => handleDetailBack(router)} style={{ color: '#fff', marginBottom: r(20) }}>返回</button>
        <div>{errorMsg}</div>
      </div>
    )
  }

  return (
    <div className="hx-shell" style={pageStyle}>
      <div style={{ position: 'fixed', left: 0, top: 0, zIndex: 10, width: '100%' }}>
        <div style={{ width: '100%', height: 'env(safe-area-inset-top)' }} />
        <div
          style={{
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            gap: r(20),
            padding: `${r(20)} ${r(30)} ${r(10)}`,
          }}
        >
          <button
            type="button"
            onClick={() => handleDetailBack(router)}
            style={{ appearance: 'none', border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
          >
            <img src="/static/images/touch-back.png" alt="返回" style={{ width: r(60), height: r(60), display: 'block' }} />
          </button>
        </div>
      </div>

      {/* 对齐旧 pt-30rpx + header h260/w544 */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end', paddingTop: r(30), flexShrink: 0 }}>
        <div
          style={{
            position: 'relative',
            margin: '0 auto',
            height: r(260),
            width: r(544),
            backgroundImage: 'url(/static/images/touch-header.png)',
            backgroundSize: '100% 100%',
            backgroundRepeat: 'no-repeat',
          }}
        >
          <div
            style={{
              position: 'absolute',
              bottom: r(20),
              right: r(80),
              display: 'flex',
              gap: r(20),
              fontSize: r(20),
              fontWeight: 600,
            }}
          >
            <button type="button" onClick={() => void openRules()} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10), border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}>
              <img src="/static/images/touch-xy.png" alt="" style={{ width: r(60), height: r(60) }} />
              <StrokeLabel text="玩法規則" />
            </button>
            <button type="button" onClick={() => setPrizeListOpen(true)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10), border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}>
              <img src="/static/images/touch-prize.png" alt="" style={{ width: r(60), height: r(60) }} />
              <StrokeLabel text="獎品信息" />
            </button>
            <button type="button" onClick={() => setPrizeRecordOpen(true)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10), border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}>
              <img src="/static/images/touch-record.png" alt="" style={{ width: r(60), height: r(60) }} />
              <StrokeLabel text="中獎記錄" />
            </button>
          </div>
        </div>

        {wishFly && wishSelect?.icon ? (
          <div
            className={styles.wishDigitMove}
            onAnimationEnd={() => {
              setWishFly(false)
              void initGameApi()
            }}
          >
            <div className={styles.wishDigitShake}>
              <img className={styles.wishDigitRotate} src="/static/images/touch-wish-light.png" alt="" style={{ width: r(230), height: r(230), display: 'block' }} />
              <div className={styles.wishDigitRotate} style={{ position: 'absolute', left: '25%', top: '15%', width: r(40), height: r(40) }}>
                <img className={styles.wishDigitRotateStar} src="/static/images/touch-wish-star.png" alt="" style={{ width: '100%', height: '100%' }} />
              </div>
              <div className={styles.wishDigitRotate} style={{ position: 'absolute', bottom: '15%', left: '20%', width: r(50), height: r(50), animationDelay: '-1s' }}>
                <img className={styles.wishDigitRotateStar} src="/static/images/touch-wish-star.png" alt="" style={{ width: '100%', height: '100%', animationDelay: '-1s' }} />
              </div>
              <div className={styles.wishDigitRotate} style={{ position: 'absolute', right: '10%', top: '20%', width: r(60), height: r(60) }}>
                <img className={styles.wishDigitRotateStar} src="/static/images/touch-wish-star.png" alt="" style={{ width: '100%', height: '100%' }} />
              </div>
              <div className={styles.wishDigitRotate} style={{ position: 'absolute', bottom: '15%', right: '20%', width: r(60), height: r(60), animationDelay: '-2s' }}>
                <img className={styles.wishDigitRotateStar} src="/static/images/touch-wish-star.png" alt="" style={{ width: '100%', height: '100%', animationDelay: '-2s' }} />
              </div>
              <img
                src={wishSelect.icon}
                alt=""
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: r(90),
                  height: r(90),
                  marginLeft: r(-45),
                  marginTop: r(-45),
                }}
              />
              <div
                className={styles.strokeText}
                style={{
                  position: 'absolute',
                  bottom: r(20),
                  left: '50%',
                  transform: 'translateX(-50%)',
                  fontSize: r(26),
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                許願道具
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* 对齐旧 game-box flex-1 px-40rpx py-20rpx；宫格 gap-y-22rpx */}
      <div
        ref={gameBoxRef}
        className="game-box"
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 0,
          padding: `${r(20)} ${r(40)}`,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            rowGap: r(22),
            paddingTop: 0,
            width: '100%',
          }}
        >
          {gameArea.map((item, index) => (
            <div
              key={item.sort_num}
              ref={(el) => { cardBoxRefs.current[index] = el }}
              className={item.nopick ? styles.cardNopick : undefined}
              onClick={() => handleClickCard(item)}
              style={{
                position: 'relative',
                width: '100%',
                // @ts-expect-error CSS vars for deal/dispel anim
                '--move-bag-x': `${item.moveBagX ?? 0}px`,
                '--move-bag-y': `${item.moveBagY ?? 0}px`,
                '--move-pond-x': `${item.movePondX ?? 0}px`,
                '--move-pond-y': `${item.movePondY ?? 0}px`,
              }}
            >
              <img src="/static/images/touch-item.png" alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'fill' }} />
              <img
                src="/static/images/touch-item-a.png"
                alt=""
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'fill',
                  opacity: item.isClick ? 1 : 0,
                  transition: 'opacity 0.1s',
                }}
              />
              {/* pb-full 撑出 1:1 宫格（对齐旧 relative w-full pb-full） */}
              <div style={{ position: 'relative', width: '100%', paddingBottom: '100%' }}>
                {item.touch_icon ? (
                  <div style={{ position: 'absolute', inset: 0 }}>
                    <div
                      key={`${item.touch_game_record_id}-${item.touch_icon}-${item.key ?? 0}`}
                      className={`${styles.cardMoveBag}${item.pull ? ` ${styles.cardMovePond}` : ''}`}
                      style={{ width: '100%', height: '100%' }}
                    >
                      <div style={{ position: 'absolute', left: r(48), right: r(48), top: r(48) }}>
                        <div style={{ position: 'relative', width: '100%', paddingBottom: '100%' }}>
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              boxSizing: 'border-box',
                              borderRadius: r(12),
                              padding: r(10),
                            }}
                          >
                            <img src={item.touch_icon} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                          </div>
                          {!item.pull ? (
                            <div
                              style={{
                                pointerEvents: 'none',
                                position: 'absolute',
                                left: '50%',
                                top: '50%',
                                width: '110%',
                                transform: 'translate(-50%, -50%)',
                              }}
                            >
                              <img
                                className={styles.packCardTop}
                                src="/static/images/touch-card-top.png"
                                alt=""
                                style={{ position: 'absolute', top: 1, width: '100%', height: 'auto' }}
                              />
                              <img
                                className={styles.packCardBottom}
                                src="/static/images/touch-card-bottom.png"
                                alt=""
                                style={{ position: 'absolute', bottom: 1, width: '100%', height: 'auto' }}
                              />
                              <img
                                className={styles.packCardComplete}
                                src="/static/images/touch-card-complete.png"
                                alt=""
                                style={{ width: '100%', height: 'auto', display: 'block' }}
                              />
                              {item.touch_num === wishSelect?.wish_digit ? (
                                <img
                                  className={styles.touchXxxAnimation}
                                  src="/static/images/touch-xxx.png"
                                  alt=""
                                  style={{
                                    position: 'absolute',
                                    left: '50%',
                                    top: '50%',
                                    width: r(150),
                                    height: r(150),
                                    marginLeft: r(-75),
                                    marginTop: r(-75),
                                    objectFit: 'contain',
                                  }}
                                />
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
        {dispelFx.key !== 0 ? (
          <div
            key={dispelFx.key}
            className={styles.touchDispelAnimation}
            style={{ left: dispelFx.left, top: dispelFx.top, pointerEvents: 'none' }}
          >
            <img src="/static/images/touch-ppp.png" alt="" style={{ width: r(150), height: r(150), objectFit: 'contain' }} />
          </div>
        ) : null}
      </div>

      {/* 对齐旧底部占位 h-400rpx + fixed 底栏 */}
      <div style={{ height: r(400), flexShrink: 0 }}>
        <div
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            boxSizing: 'border-box',
            width: '100%',
            flexShrink: 0,
            padding: `0 ${r(20)} ${r(20)}`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: r(120),
              borderTopLeftRadius: r(40),
              borderTopRightRadius: r(40),
              background: '#333E51',
            }}
          />
          {/* 对齐旧 com-welfare-task mx-auto mb-20rpx relative */}
          <div style={{ position: 'relative', margin: `0 auto ${r(20)}`, width: 'fit-content' }}>
            <WelfareTask mode="TOUCH" onToast={showToast} />
          </div>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <div ref={cardPondRef} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}>
              <div style={{ position: 'relative' }}>
                <img src="/static/images/touch-cardp.png" alt="" style={{ height: r(220), width: r(190), display: 'block' }} />
                {detail && detail.touch_digit.length > 0 && gamePackage.touch_num > 0 ? (
                  <div style={{ position: 'absolute', inset: r(20), bottom: r(34) }}>
                    {detail.touch_digit.map((item, index) => (
                      <img
                        key={`${item.touch_num}-${index}`}
                        className={styles.touchDigitItemShow}
                        src={item.icon}
                        alt=""
                        style={{
                          position: 'absolute',
                          width: r(70),
                          height: r(70),
                          left: item.left,
                          top: item.top,
                          transform: item.transform,
                        }}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', fontSize: r(26), color: '#fff', fontWeight: 600 }}>
                <span>碰撞（</span>
                <span style={{ minWidth: r(30), textAlign: 'center' }}>{gamePackage.touch_num}</span>
                <span>）</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => (playGame ? void openPack() : startGame())}
              style={{
                position: 'relative',
                height: r(200),
                width: r(290),
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
              }}
            >
              <img src="/static/images/touch-play.png" alt="" style={{ width: '100%', height: '100%', display: 'block' }} />
              <div style={{ position: 'absolute', bottom: r(34), left: '50%', transform: 'translateX(-50%)' }}>
                <span
                  style={{
                    color: '#fff',
                    fontFamily: 'PingFang SC, PingFang TC, sans-serif',
                    fontWeight: 900,
                    fontSize: r(32),
                    WebkitTextStroke: '2px #000',
                    paintOrder: 'stroke fill',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {playGame ? '拆包' : '開始游戲'}
                </span>
              </div>
              {detail && detail.box.free_lottery_num > 0 && !playGame ? (
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: r(-40),
                    textAlign: 'center',
                    fontSize: r(20),
                    color: '#fff',
                    fontWeight: 600,
                  }}
                >
                  {`- 可用免費抽${detail.box.free_lottery_num}次 -`}
                </div>
              ) : null}
            </button>

            <div ref={cardBagRef} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}>
              <div style={{ position: 'relative' }}>
                <img src="/static/images/touch-cardb.png" alt="" style={{ height: r(220), width: r(190), display: 'block' }} />
                <div style={{ position: 'absolute', inset: r(20), bottom: r(34) }}>
                  {unOpenCardList.map((item, index) => (
                    <div
                      key={index}
                      className={styles.touchDigitItemShow}
                      style={{
                        position: 'absolute',
                        width: r(70),
                        height: r(70),
                        left: item.left,
                        top: item.top,
                        transform: item.transform,
                      }}
                    >
                      <img
                        className={styles.touchDigitItemMove}
                        src="/static/images/touch-card-complete.png"
                        alt=""
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', fontSize: r(26), color: '#fff', fontWeight: 600 }}>
                <span>獎品包（</span>
                <span style={{ minWidth: r(30), textAlign: 'center' }}>{unOpenCardList.length}</span>
                <span>）</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <SelectWishDigit
        open={wishShow}
        list={wishList}
        onSelect={handleSelectWishDigit}
        onToast={showToast}
      />

      <LimitedPreviewModal
        open={previewOpen}
        mode="TOUCH"
        params={{ touch_id: touchId, num: 1 }}
        onClose={() => setPreviewOpen(false)}
        onNeedLogin={() => {
          setPreviewOpen(false)
          setLoginOpen(true)
        }}
        onNeedRecharge={() => setRechargeOpen(true)}
        onSuccess={(detailResult) => {
          const oid = Number((detailResult as PayOrderDetail & { order_id?: number }).order_id ?? 0)
          const wishes = (detailResult as PayOrderDetail & { wish_list?: TouchWishItem[] }).wish_list ?? []
          setOrderId(oid)
          setWishList(wishes)
          setWishShow(true)
          setPlayGame(true)
          if (detail && detail.box.free_lottery_num > 0) void loadDetail()
        }}
        onToast={showToast}
      />

      <RechargeModal
        open={rechargeOpen}
        onClose={() => setRechargeOpen(false)}
        onNeedLogin={() => {
          setRechargeOpen(false)
          setLoginOpen(true)
        }}
        onToast={showToast}
      />

      {/* 对齐旧 custom-animation mode=TOUCH：票面+flip+touch 卡，无再衝一次 */}
      <OpenAnimation
        open={lotteryOpen}
        prize={lotteryPrize}
        mode="TOUCH"
        welfareMode="TOUCH"
        onClose={() => {
          setLotteryOpen(false)
          setLotteryPrize(null)
          initGameArea()
          void loadDetail()
        }}
        onToast={showToast}
      />

      <TouchSpecialAnimation
        open={specialOpen}
        touchNum={gamePackage.touch_num}
        onClose={() => {
          setSpecialOpen(false)
          setLotteryOpen(true)
        }}
      />

      <TouchPrizeListModal
        open={prizeListOpen}
        list={detail?.prize_list ?? []}
        onClose={() => setPrizeListOpen(false)}
      />

      <TouchPrizeRecordModal
        open={prizeRecordOpen}
        touchId={touchId}
        onClose={() => setPrizeRecordOpen(false)}
      />

      {rulesOpen ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 970,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onClick={() => setRulesOpen(false)}
          role="presentation"
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '90vw',
              borderRadius: r(20),
              background: 'url(/static/images/touch-bg.png) center / cover no-repeat',
              overflow: 'hidden',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: r(10), padding: r(20) }}>
              <img src="/static/images/touch-xy.png" alt="" style={{ width: r(60), height: r(60) }} />
              <span className={styles.strokeText} style={{ fontSize: r(30), fontWeight: 600 }}>玩法規則</span>
            </div>
            <div
              style={{
                margin: `0 ${r(20)} ${r(20)}`,
                height: '50vh',
                overflowY: 'auto',
                borderRadius: r(20),
                background: '#fff',
                border: '2px solid #000',
                padding: r(20),
              }}
              // 规则 HTML 来自运营后台文章
              dangerouslySetInnerHTML={{ __html: rulesHtml || '<p style="color:#666">暫無規則</p>' }}
            />
          </div>
        </div>
      ) : null}

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void loadDetail()
        }}
      />

      {toast ? (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            top: '45%',
            transform: 'translate(-50%, -50%)',
            zIndex: 9999,
            background: 'rgba(0,0,0,0.78)',
            color: '#fff',
            padding: `${r(16)} ${r(28)}`,
            borderRadius: r(12),
            fontSize: r(26),
            maxWidth: '80vw',
            textAlign: 'center',
          }}
        >
          {toast}
        </div>
      ) : null}
    </div>
  )
}

export function TouchPage() {
  return (
    <Suspense fallback={<div className="hx-shell" style={{ backgroundImage: 'url(/static/images/touch-bg.png)', backgroundSize: '100% 100%' }} />}>
      <TouchPageInner />
    </Suspense>
  )
}
