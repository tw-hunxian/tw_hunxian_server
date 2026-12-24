'use client'

import type { CSSProperties, UIEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchUserInfo, getStoredToken, LoginModal } from '@/components/auth/login-modal'
import {
  emptyDiyItem,
  SelectPrizeModal,
  type DiyItem,
  type SelectPrizeData,
  type SelectPrizeType,
} from '@/components/diy/select-prize-modal'
import { LimitedPreviewModal, type PayOrderDetail } from '@/components/pay/preview-modal'
import { RechargeModal } from '@/components/pay/recharge-modal'
import { OpenAnimation } from '@/components/play/open-animation'
import { WelfareTask } from '@/components/welfare/welfare-task'
import type { ApiResult } from '@/lib/response'
import styles from './diy.module.css'

const r = (value: number) => `calc(${value} * var(--rpx))`
const DETAIL_BACK_KEY = 'hx:detail-back'
const UNIT = '水晶'
const RECORD_PAGE_SIZE = 10
const RECORD_MAX_PAGE = 3
const RULES_ARTICLE_ID = 8

function handleDetailBack(router: { back: () => void, replace: (href: string) => void }) {
  if (sessionStorage.getItem(DETAIL_BACK_KEY) === '1') {
    sessionStorage.removeItem(DETAIL_BACK_KEY)
    router.back()
    return
  }
  router.replace('/')
}

function formatProb(value: number) {
  return (Math.round(value * 100) / 100).toFixed(2)
}

function formatComma(value: number | string) {
  const n = Math.round(Number(value) || 0)
  return n.toLocaleString('en-US')
}

function calcSinglePrice(
  dreamCost: number,
  baseCost: number,
  probabilityPct: number,
  profitRate: number,
): string {
  if (!dreamCost || !baseCost) return '0'
  const p = probabilityPct * 0.01
  // （100%+利润率）*((梦想成本*P)+(基础成本*(1-P)))，取整
  const all = profitRate * (dreamCost * p + baseCost * (1 - p))
  return String(Math.round(all))
}

type DiyOrderItem = {
  diy_order_id: number
  nickname: string
  name: string
  cover_pic: string
  badge_pic: string
  probability: number
  create_time: string
}

type DiyPayItem = {
  is_wish_goods?: number
  cover_pic: string
  name: string
  level?: number
  level_name?: string
  price: number
  cost_price: number
  recovery_price: number
  animation_url?: string
}

async function fetchApi<T>(
  path: string,
  withAuth = false,
): Promise<{ ok: boolean, unauthorized: boolean, data: T | null, msg: string }> {
  const headers: HeadersInit = {}
  if (withAuth) {
    const token = getStoredToken()
    if (token) headers.Authorization = `Bearer ${token}`
  }
  try {
    const res = await fetch(path, { headers, cache: 'no-store' })
    if (res.status === 401) return { ok: false, unauthorized: true, data: null, msg: '請先登入' }
    const json = (await res.json()) as ApiResult<T>
    if (json.code !== 0) return { ok: false, unauthorized: false, data: null, msg: json.msg || '請求失敗' }
    return { ok: true, unauthorized: false, data: json.data, msg: json.msg }
  }
  catch {
    return { ok: false, unauthorized: false, data: null, msg: '網絡異常' }
  }
}

function StrokeLabel({ text, fontSize = r(22) }: { text: string, fontSize?: string }) {
  return (
    <span className={styles.strokeText} style={{ fontSize, fontWeight: 600, whiteSpace: 'nowrap' }}>
      {text}
    </span>
  )
}

function remapDiyPayResult(raw: unknown): PayOrderDetail {
  const listSrc: DiyPayItem[] = Array.isArray(raw)
    ? raw as DiyPayItem[]
    : Array.isArray((raw as PayOrderDetail | null)?.list)
      ? (raw as PayOrderDetail).list as unknown as DiyPayItem[]
      : []
  const list = listSrc.map(item => ({
    cover_pic: item.cover_pic || '',
    name: item.name || '',
    level: item.is_wish_goods ? 1000 : (item.level ?? 0),
    level_name: item.level_name || '',
    price: Number(item.price ?? 0),
    cost_price: Number(item.cost_price ?? 0),
    recovery_price: Number(item.recovery_price ?? 0),
    animation_url: item.animation_url || '',
  }))
  return {
    first: { name: '', level: 0, animation_url: '' },
    list,
  }
}

export function DiyPage() {
  const router = useRouter()
  const machineRef = useRef<HTMLDivElement>(null)
  const buyLockRef = useRef(false)
  const probLockRef = useRef(false)
  const pendingBuyNum = useRef<number | null>(null)
  const recordReqId = useRef(0)
  const recordLoadingMoreRef = useRef(false)
  const scaleRef = useRef(0)

  const [toast, setToast] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [vipLevel, setVipLevel] = useState(0)
  const [loggedIn, setLoggedIn] = useState(false)
  const [diyProfitRate, setDiyProfitRate] = useState(26)

  const [prizeData, setPrizeData] = useState<SelectPrizeData>(() => ({
    big: emptyDiyItem(),
    small: emptyDiyItem(),
  }))
  const [selectOpen, setSelectOpen] = useState(false)
  const [currentTab, setCurrentTab] = useState<SelectPrizeType>('big')
  const [sortVal, setSortVal] = useState<'asc' | 'desc'>('desc')

  const [sliderValue, setSliderValue] = useState(0.01)
  const probability = formatProb(sliderValue)

  const [segmented, setSegmented] = useState(0) // 0 拼拼記錄 / 1 我的記錄
  const [recordList, setRecordList] = useState<DiyOrderItem[]>([])
  const [recordPage, setRecordPage] = useState(1)
  const [recordFinished, setRecordFinished] = useState(false)
  const [recordLoading, setRecordLoading] = useState(false)
  const [recordLoadingMore, setRecordLoadingMore] = useState(false)

  const [floatingActive, setFloatingActive] = useState(false)
  const [floatingMinH, setFloatingMinH] = useState(120)
  const [floatingMaxH, setFloatingMaxH] = useState(480)

  const [rulesOpen, setRulesOpen] = useState(false)
  const [rulesHtml, setRulesHtml] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [rechargeOpen, setRechargeOpen] = useState(false)
  const [previewParams, setPreviewParams] = useState<{
    wish_id: number
    floors_id: number
    wish_probability: string
    compute_price: string
    num: number
  } | null>(null)
  const [animOpen, setAnimOpen] = useState(false)
  const [skipAnim, setSkipAnim] = useState(false)
  const [lotteryPrize, setLotteryPrize] = useState<PayOrderDetail | null>(null)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(''), 1800)
  }, [])

  const profitRate = 1 + Number(diyProfitRate || 0) / 100
  const dreamCost = Number(prizeData.big.cost_price) || 0
  const baseCost = Number(prizeData.small.cost_price) || 0
  const singlePrice = useMemo(
    () => calcSinglePrice(dreamCost, baseCost, Number(probability), profitRate),
    [dreamCost, baseCost, probability, profitRate],
  )

  const btns = useMemo(() => [
    { name: '十連抽', num: 10, image: '/static/images/diy-btn-10.png', price: formatComma(Number(singlePrice) * 10) },
    { name: '三連抽', num: 3, image: '/static/images/diy-btn-3.png', price: formatComma(Number(singlePrice) * 3) },
    { name: '單抽', num: 1, image: '/static/images/diy-btn-1.png', price: formatComma(Number(singlePrice) * 1) },
  ], [singlePrice])

  const diyShow = vipLevel >= 2 // VIP2 及以上才能購買

  const refreshUser = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setLoggedIn(false)
      setVipLevel(0)
      return
    }
    const user = await fetchUserInfo(token)
    if (!user) {
      setLoggedIn(false)
      setVipLevel(0)
      return
    }
    setLoggedIn(true)
    setVipLevel(user.vip_level ?? 0)
  }, [])

  const loadProfitRate = useCallback(async () => {
    const res = await fetchApi<{ diy_profit_rate?: number | string }>('/api/client/global/initConfig')
    if (res.ok && res.data) {
      const rate = Number(res.data.diy_profit_rate)
      if (!Number.isNaN(rate)) setDiyProfitRate(rate)
    }
  }, [])

  const loadRecords = useCallback(async (page: number, action: number, replace: boolean) => {
    if (!getStoredToken()) return
    if (!replace && recordLoadingMoreRef.current) return
    if (replace) {
      setRecordList([])
      setRecordPage(1)
      setRecordFinished(false)
      setRecordLoadingMore(false)
      recordLoadingMoreRef.current = false
      setRecordLoading(true)
      scaleRef.current = 0
    }
    else {
      recordLoadingMoreRef.current = true
      setRecordLoadingMore(true)
    }
    const reqId = ++recordReqId.current
    const scaleQs = !replace && scaleRef.current > 0 ? `&scale=${scaleRef.current}` : ''
    const res = await fetchApi<{ total: number, list: DiyOrderItem[] }>(
      `/api/client/diy/orderList?page=${page}&page_size=${RECORD_PAGE_SIZE}&action=${action}${scaleQs}`,
      true,
    )
    if (reqId !== recordReqId.current) return
    setRecordLoading(false)
    setRecordLoadingMore(false)
    recordLoadingMoreRef.current = false
    if (res.unauthorized) {
      setLoggedIn(false)
      return
    }
    if (!res.ok || !res.data) return
    if (page === 1 && res.data.list.length > 0) {
      scaleRef.current = res.data.list.reduce(
        (max, item) => Math.max(max, Number(item.diy_order_id ?? 0)),
        0,
      )
    }
    setRecordList(prev => (replace ? res.data!.list : [...prev, ...res.data!.list]))
    setRecordPage(page)
    const shortPage = res.data.list.length < RECORD_PAGE_SIZE
    const hitTotal = page * RECORD_PAGE_SIZE >= res.data.total
    const hitMaxPage = page >= RECORD_MAX_PAGE
    setRecordFinished(shortPage || hitTotal || hitMaxPage)
  }, [])

  useEffect(() => {
    void refreshUser()
    void loadProfitRate()
  }, [refreshUser, loadProfitRate])

  useEffect(() => {
    if (!loggedIn) {
      setRecordList([])
      return
    }
    void loadRecords(1, segmented, true)
  }, [loggedIn, segmented, loadRecords])

  // 浮窗锚点：对齐旧 getRect('.machine') → [windowH - machineBottom + 30, windowH * 0.8]
  useEffect(() => {
    function measure() {
      const el = machineRef.current
      const windowHeight = window.innerHeight
      if (!el) {
        setFloatingMinH(120)
        setFloatingMaxH(Math.floor(windowHeight * 0.8))
        return
      }
      const rect = el.getBoundingClientRect()
      const minH = Math.max(80, Math.floor(windowHeight - rect.bottom + 30))
      const maxH = Math.floor(windowHeight * 0.8)
      setFloatingMinH(minH)
      setFloatingMaxH(Math.max(minH + 40, maxH))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  function handleSelectClick(type: SelectPrizeType) {
    setCurrentTab(type)
    setSortVal(type === 'big' ? 'desc' : 'asc')
    setSelectOpen(true)
  }

  function handleSelect(item: DiyItem) {
    setPrizeData((prev) => {
      if (currentTab === 'big') return { ...prev, big: item }
      return { ...prev, small: item }
    })
  }

  function handleSelectStep(type: SelectPrizeType) {
    setCurrentTab(type)
    setSortVal(type === 'big' ? 'desc' : 'asc')
  }

  function handleProbabilityBtn(dir: '+' | '-') {
    if (probLockRef.current) return
    probLockRef.current = true
    window.setTimeout(() => { probLockRef.current = false }, 800)
    setSliderValue((prev) => {
      if (dir === '+') {
        const next = prev < 80 ? Math.round((prev + 0.01) * 100) / 100 : 80
        return Math.min(80, next)
      }
      const next = prev > 0.01 ? Math.round((prev - 0.01) * 100) / 100 : 0.01
      return Math.max(0.01, next)
    })
  }

  function handleSegmentedClick(index: number) {
    if (!getStoredToken()) {
      setLoginOpen(true)
      return
    }
    setSegmented(index)
  }

  function handleRecordScroll(e: UIEvent<HTMLDivElement>) {
    if (!loggedIn || recordFinished || recordLoading || recordLoadingMoreRef.current) return
    if (recordPage >= RECORD_MAX_PAGE) return
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight > 80) return
    void loadRecords(recordPage + 1, segmented, false)
  }

  function startPreview(num: number) {
    setPreviewParams({
      wish_id: prizeData.big.diy_id,
      floors_id: prizeData.small.diy_id,
      wish_probability: probability,
      compute_price: singlePrice,
      num,
    })
    setPreviewOpen(true)
  }

  function handleBuy(num: number) {
    if (buyLockRef.current) return
    buyLockRef.current = true
    window.setTimeout(() => { buyLockRef.current = false }, 1200)

    if (!diyShow) {
      showToast('VIP2及以上用戶才能購買')
      return
    }
    if (!getStoredToken()) {
      showToast('登錄之後才能購買~')
      pendingBuyNum.current = num
      setLoginOpen(true)
      return
    }
    if (!prizeData.big.diy_id) {
      showToast('請添加夢想大獎')
      return
    }
    if (!prizeData.small.diy_id) {
      showToast('請添加基礎獎')
      return
    }
    startPreview(num)
  }

  async function openRules() {
    setRulesOpen(true)
    if (rulesHtml) return
    try {
      const res = await fetch(`/api/client/global/articleDetail?article_id=${RULES_ARTICLE_ID}`, { cache: 'no-store' })
      const json = (await res.json()) as ApiResult<{ content: string }>
      if (json.code === 0 && json.data) setRulesHtml(json.data.content || '')
    }
    catch {
      // ignore
    }
  }

  const pageStyle: CSSProperties = {
    backgroundColor: 'transparent',
    backgroundImage: 'url(/static/images/diy-bg.png)',
    backgroundSize: '100% 100%',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
  }

  const floatingHeight = floatingActive ? floatingMaxH : floatingMinH
  const probPct = Number(probability)

  return (
    <div className="hx-shell" style={pageStyle}>
      <div style={{ position: 'relative', zIndex: 10, width: '100%', flexShrink: 0 }}>
        <div style={{ width: '100%', height: 'env(safe-area-inset-top)' }} />
        <div
          style={{
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            gap: r(20),
            padding: `${r(20)} ${r(30)} ${r(10)}`,
            fontSize: r(22),
            fontWeight: 600,
            color: '#fff',
          }}
        >
          <button
            type="button"
            onClick={() => handleDetailBack(router)}
            style={{ appearance: 'none', border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}>
              <img src="/static/images/diy-back.png" alt="返回" style={{ width: r(60), height: r(60) }} />
              <StrokeLabel text="返回" />
            </div>
          </button>
          <button
            type="button"
            onClick={() => void openRules()}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              padding: 0,
              marginLeft: 'auto',
              cursor: 'pointer',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}>
              <img src="/static/images/diy-xy.png" alt="規則" style={{ width: r(60), height: r(60) }} />
              <StrokeLabel text="規則" />
            </div>
          </button>
          <button
            type="button"
            onClick={() => router.push('/bag')}
            style={{ appearance: 'none', border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}>
              <img src="/static/images/diy-bag.png" alt="賞袋" style={{ width: r(60), height: r(60) }} />
              <StrokeLabel text="賞袋" />
            </div>
          </button>
        </div>
      </div>

      <div className="hx-scroll" style={{ paddingBottom: r(40) }}>
        <div style={{ position: 'relative' }}>
          <div
            ref={machineRef}
            className="machine"
            style={{
              position: 'relative',
              margin: '0 auto',
              height: r(1073),
              width: r(668),
              backgroundImage: 'url(/static/images/diy-machine.png)',
              backgroundSize: '100% 100%',
              backgroundRepeat: 'no-repeat',
            }}
          >
            {/* 大奖选择 */}
            <button
              type="button"
              onClick={() => handleSelectClick('big')}
              style={{
                position: 'absolute',
                left: '50%',
                top: r(205),
                width: r(235),
                height: r(235),
                transform: 'translateX(-50%)',
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
              }}
            >
              {prizeData.big.diy_id ? (
                <img
                  className={styles.vibrate1}
                  src={prizeData.big.cover_pic}
                  alt={prizeData.big.name}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              ) : (
                <img src="/static/images/diy-select-big.png" alt="挑選夢想獎" style={{ width: '100%', height: '100%' }} />
              )}
            </button>

            {/* 梦想成本展示 */}
            <div style={{ position: 'absolute', left: '50%', top: r(460), transform: 'translateX(-50%)' }}>
              <div style={{ position: 'relative', height: r(111), width: r(167) }}>
                <img src="/static/images/diy-gold.png" alt="" style={{ width: '100%', height: '100%' }} />
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: r(4), // 数字与「水晶」描边不贴死
                    paddingBottom: r(14),
                    color: '#fff',
                    fontWeight: 600,
                  }}
                >
                  <div
                    className={styles.strokeTextDark}
                    style={{ fontFamily: 'var(--font-outfit)', fontSize: r(22) }}
                  >
                    {prizeData.big.cost_price || '0.00'}
                  </div>
                  <div className={styles.strokeTextDark} style={{ fontSize: r(16) }}>{UNIT}</div>
                </div>
              </div>
            </div>

            {/* 基础奖选择 */}
            <button
              type="button"
              onClick={() => handleSelectClick('small')}
              style={{
                position: 'absolute',
                right: r(68),
                top: r(422),
                width: r(176),
                height: r(176),
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
              }}
            >
              {prizeData.small.diy_id ? (
                <>
                  <img
                    src={prizeData.small.cover_pic}
                    alt={prizeData.small.name}
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: 4,
                      width: r(140),
                      height: r(140),
                      borderRadius: '50%',
                      transform: 'translateX(-50%)',
                      objectFit: 'cover',
                    }}
                  />
                  <img src="/static/images/diy-select-small-a.png" alt="" style={{ width: '100%', height: '100%', position: 'relative' }} />
                </>
              ) : (
                <img src="/static/images/diy-select-small.png" alt="挑選基礎獎" style={{ width: '100%', height: '100%' }} />
              )}
            </button>

            {/* 概率滑块；条宽按资源 338×46，flexShrink:0 避免被挤窄 */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: r(620),
                display: 'flex',
                alignItems: 'center',
                gap: r(18),
                transform: 'translateX(-50%)',
              }}
            >
              <button
                type="button"
                onClick={() => handleProbabilityBtn('-')}
                style={{
                  appearance: 'none',
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  cursor: 'pointer',
                  flexShrink: 0,
                  width: r(59),
                  height: r(59),
                }}
              >
                <img src="/static/images/diy-minus.png" alt="-" style={{ width: '100%', height: '100%' }} />
              </button>
              <div
                style={{
                  position: 'relative',
                  flexShrink: 0,
                  height: r(46),
                  width: r(338),
                  backgroundImage: 'url(/static/images/diy-slider-bg.png)',
                  backgroundSize: '100% 100%',
                  backgroundRepeat: 'no-repeat',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    height: r(14),
                    width: r(308),
                    transform: 'translate(-50%, -50%)',
                  }}
                >
                  <div
                    style={{
                      pointerEvents: 'none',
                      position: 'relative',
                      height: '100%',
                      borderRadius: 9999,
                      background: '#E4F52E',
                      width: `${probability}%`, // 旧版直接用概率值当宽度，上限 80%
                    }}
                  >
                    <div
                      className="font-OutfitMedium"
                      style={{
                        position: 'absolute',
                        bottom: '100%',
                        right: 0,
                        width: r(100),
                        marginRight: r(-50),
                        padding: `${r(8)} 0 ${r(14)}`,
                        textAlign: 'center',
                        fontSize: r(20), // 旧版无 font-bold，OutfitMedium 即可
                        backgroundImage: 'url(/static/images/diy-tips-bg.png)',
                        backgroundSize: '100% 100%',
                        backgroundRepeat: 'no-repeat',
                      }}
                    >
                      {`${probability}%`}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0.01}
                    max={80}
                    step={0.01}
                    value={sliderValue}
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      setSliderValue(Number.isNaN(v) ? 0.01 : v)
                    }}
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: '50%',
                      margin: 0,
                      padding: 0,
                      width: '100%',
                      height: '200%',
                      transform: 'translateY(-50%)',
                      opacity: 0,
                      cursor: 'pointer',
                    }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleProbabilityBtn('+')}
                style={{
                  appearance: 'none',
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  cursor: 'pointer',
                  flexShrink: 0,
                  width: r(59),
                  height: r(59),
                }}
              >
                <img src="/static/images/diy-plus.png" alt="+" style={{ width: '100%', height: '100%' }} />
              </button>
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  bottom: r(-20),
                  paddingTop: r(4),
                  textAlign: 'center',
                  fontSize: r(20),
                  color: '#000',
                  fontWeight: 700,
                  transform: 'translateX(-50%)',
                  whiteSpace: 'nowrap',
                }}
              >
                向右滑動增加概率
              </div>
            </div>

            {/* 抽獎按鈕 */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: r(690),
                boxSizing: 'border-box',
                width: '100%',
                display: 'flex',
                gap: r(20),
                padding: `0 ${r(100)}`,
                transform: 'translateX(-50%)',
              }}
            >
              {btns.map(item => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => handleBuy(item.num)}
                  style={{
                    boxSizing: 'border-box',
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingTop: r(18),
                    color: '#000',
                    appearance: 'none',
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  <img
                    src={item.image}
                    alt={item.name}
                    style={{
                      width: r(120),
                      height: r(120),
                      transform: `rotate(${probPct * 3}deg)`,
                    }}
                  />
                  <div
                    style={{
                      marginTop: r(10),
                      boxSizing: 'border-box',
                      width: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: '#fff',
                      padding: `${r(6)} 0`,
                      border: '2px solid #000',
                    }}
                  >
                    <div
                      className="font-AaWeiLaiHeijf"
                      style={{ whiteSpace: 'nowrap', fontSize: r(28), lineHeight: 1, fontStyle: 'italic' }}
                    >
                      {item.name}
                    </div>
                    <div
                      className="font-OutfitMedium"
                      style={{
                        marginTop: r(6),
                        whiteSpace: 'nowrap',
                        fontSize: r(20),
                        fontWeight: 600,
                        lineHeight: 1,
                      }}
                    >
                      {item.price}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            <div style={{ position: 'absolute', bottom: r(26), left: '50%', transform: 'translateX(-50%)' }}>
              <WelfareTask mode="DIY" onToast={showToast} />
            </div>
          </div>
        </div>
      </div>

      {/* 浮窗记录 */}
      <div className={styles.floatingPanel}>
        <div className={styles.floatingSheet} style={{ height: floatingHeight }}>
          <button
            type="button"
            className={styles.floatingHint}
            style={{ pointerEvents: 'auto', border: 'none', cursor: 'pointer' }}
            onClick={() => setFloatingActive(v => !v)}
          >
            {floatingActive ? '↓ 下划收起記錄' : '↑ 上划查看完整記錄'}
          </button>
          <div className={styles.floatingTabs}>
            <button
              type="button"
              onClick={() => handleSegmentedClick(0)}
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
              }}
            >
              <img
                src="/static/images/diy-tab-1-a.png"
                alt=""
                style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  zIndex: 1,
                  height: r(120),
                  width: r(454),
                  opacity: segmented === 0 ? 1 : 0,
                }}
              />
              <img
                src="/static/images/diy-tab-1.png"
                alt="拼拼記錄"
                style={{ height: r(100), width: r(450), opacity: segmented === 0 ? 0 : 1 }}
              />
            </button>
            <button
              type="button"
              onClick={() => handleSegmentedClick(1)}
              style={{
                position: 'absolute',
                bottom: 0,
                right: 0,
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
              }}
            >
              <img
                src="/static/images/diy-tab-2-a.png"
                alt=""
                style={{
                  position: 'absolute',
                  bottom: 0,
                  right: 0,
                  zIndex: 1,
                  height: r(120),
                  width: r(454),
                  opacity: segmented === 1 ? 1 : 0,
                }}
              />
              <img
                src="/static/images/diy-tab-2.png"
                alt="我的記錄"
                style={{ height: r(100), width: r(450), opacity: segmented === 1 ? 0 : 1 }}
              />
            </button>
          </div>

          {loggedIn ? (
            <div className={styles.floatingList} onScroll={handleRecordScroll}>
              <div style={{ padding: r(24) }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: r(16) }}>
                  {recordList.map(item => (
                    <div
                      key={item.diy_order_id}
                      style={{
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        gap: r(10),
                        overflow: 'hidden',
                        borderRadius: 8,
                        background: '#333333',
                        padding: r(16),
                        border: '1px solid #000',
                      }}
                    >
                      {item.badge_pic ? (
                        <img
                          src={item.badge_pic}
                          alt=""
                          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : null}
                      <img
                        src={item.cover_pic}
                        alt=""
                        style={{
                          position: 'relative',
                          width: r(92),
                          height: r(92),
                          borderRadius: r(12),
                          background: '#000',
                          objectFit: 'cover',
                          flexShrink: 0,
                        }}
                      />
                      <div
                        className={item.badge_pic ? styles.strokeText : undefined}
                        style={{
                          position: 'relative',
                          flex: 1,
                          fontSize: r(24),
                          fontWeight: 700,
                          color: '#fff',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {item.name}
                      </div>
                      <div
                        style={{
                          position: 'relative',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-end',
                          justifyContent: 'center',
                          fontSize: r(16),
                          flexShrink: 0,
                        }}
                      >
                        {segmented === 0 ? (
                          <div
                            className={item.badge_pic ? styles.strokeText : undefined}
                            style={{ fontSize: r(16), fontWeight: 700, color: '#fff' }}
                          >
                            {item.nickname}
                          </div>
                        ) : null}
                        <div
                          className={item.badge_pic ? styles.strokeText : undefined}
                          style={{
                            fontSize: r(16),
                            lineHeight: 1,
                            color: item.badge_pic ? '#fff' : '#999999',
                          }}
                        >
                          {item.create_time}
                        </div>
                      </div>
                      <div
                        style={{
                          position: 'absolute',
                          right: 0,
                          top: 0,
                          borderBottomLeftRadius: 9999,
                          background: '#FFD54B',
                          padding: `${r(4)} ${r(10)} ${r(4)} ${r(20)}`,
                          fontSize: r(16),
                          color: '#262626',
                          fontWeight: 600,
                        }}
                      >
                        {`${item.probability}%`}
                      </div>
                    </div>
                  ))}
                  {recordLoading ? (
                    <div style={{ textAlign: 'center', color: '#fff', fontSize: r(22) }}>載入中…</div>
                  ) : null}
                  {!recordLoading && recordList.length === 0 ? (
                    <div style={{ textAlign: 'center', color: '#999', fontSize: r(22), padding: r(40) }}>暫無資料</div>
                  ) : null}
                  {recordLoadingMore ? (
                    <div style={{ textAlign: 'center', color: '#fff', fontSize: r(22) }}>載入更多…</div>
                  ) : null}
                  {recordFinished && recordList.length > 0 ? (
                    <div style={{ textAlign: 'center', color: '#666', fontSize: r(22) }}>沒有更多了</div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#222222',
                minHeight: r(160),
              }}
            >
              <button
                type="button"
                onClick={() => handleSegmentedClick(0)}
                style={{
                  background: '#FFCB10',
                  color: '#000',
                  border: 'none',
                  borderRadius: r(12),
                  padding: `${r(16)} ${r(32)}`,
                  fontSize: r(26),
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                登錄后查看
              </button>
            </div>
          )}
        </div>
      </div>

      <SelectPrizeModal
        open={selectOpen}
        type={currentTab}
        sortVal={sortVal}
        prizeData={prizeData}
        unit={UNIT}
        onClose={() => setSelectOpen(false)}
        onSelect={handleSelect}
        onStep={handleSelectStep}
        onToast={showToast}
      />

      <LimitedPreviewModal
        open={previewOpen}
        mode="DIY"
        params={previewParams}
        unit={UNIT}
        onClose={() => setPreviewOpen(false)}
        onNeedLogin={() => {
          setPreviewOpen(false)
          setLoginOpen(true)
        }}
        onNeedRecharge={() => setRechargeOpen(true)}
        onToast={showToast}
        onFail={() => {
          setAnimOpen(false)
          setLotteryPrize(null)
        }}
        onSuccess={(detail, meta) => {
          setSkipAnim(meta.skipAnimation)
          setLotteryPrize(remapDiyPayResult(detail))
          setAnimOpen(true)
        }}
      />

      <RechargeModal
        open={rechargeOpen}
        unit={UNIT}
        onClose={() => setRechargeOpen(false)}
        onNeedLogin={() => {
          setRechargeOpen(false)
          setLoginOpen(true)
        }}
        onToast={showToast}
      />

      <OpenAnimation
        open={animOpen}
        mode="DIY"
        welfareMode="DIY"
        prize={lotteryPrize}
        skipAnimation={skipAnim}
        onToast={showToast}
        onClose={() => {
          setAnimOpen(false)
          setLotteryPrize(null)
          if (loggedIn) void loadRecords(1, segmented, true)
        }}
        onAgain={() => {
          setAnimOpen(false)
          setLotteryPrize(null)
          if (previewParams) setPreviewOpen(true)
        }}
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
              background: 'url(/static/images/diy-bg.png) center / cover no-repeat',
              overflow: 'hidden',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: r(10), padding: r(20) }}>
              <img src="/static/images/diy-xy.png" alt="" style={{ width: r(60), height: r(60) }} />
              <StrokeLabel text="玩法規則" fontSize={r(30)} />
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
              dangerouslySetInnerHTML={{ __html: rulesHtml || '<p style="color:#666">暫無規則</p>' }}
            />
          </div>
        </div>
      ) : null}

      <LoginModal
        open={loginOpen}
        onClose={() => {
          setLoginOpen(false)
          pendingBuyNum.current = null
        }}
        onLoggedIn={() => {
          setLoginOpen(false)
          const num = pendingBuyNum.current
          pendingBuyNum.current = null
          void (async () => {
            await refreshUser()
            if (num === null) return
            const user = await fetchUserInfo(getStoredToken())
            if (!user || (user.vip_level ?? 0) < 2) {
              showToast('VIP2及以上用戶才能購買')
              return
            }
            if (!prizeData.big.diy_id) {
              showToast('請添加夢想大獎')
              return
            }
            if (!prizeData.small.diy_id) {
              showToast('請添加基礎獎')
              return
            }
            startPreview(num)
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
