'use client'

import type { CSSProperties, UIEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { KingPrizeCard, type KingPrizeCardData } from '@/components/king/prize-card'
import { KingRankModal } from '@/components/king/rank-modal'
import { KingRecordCard, type KingRecordCardData } from '@/components/king/record-card'
import recordTabsStyles from '@/components/king/record-tabs.module.css'
import { CustomLevel } from '@/components/level/custom-level'
import { LimitedPreviewModal, type PayOrderDetail } from '@/components/pay/preview-modal'
import { RechargeModal } from '@/components/pay/recharge-modal'
import { OpenAnimation } from '@/components/play/open-animation'
import { WelfareTask } from '@/components/welfare/welfare-task'
import { getLevelConfig } from '@/config/level'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

const DETAIL_BACK_KEY = 'hx:detail-back' // 首页进详情时写入；有则 back，否则回首页

function handleDetailBack(router: { back: () => void, replace: (href: string) => void }) {
  // 对齐旧页面栈：从哪个玩法进就回到哪个；深链/刷新无栈则回首页
  if (sessionStorage.getItem(DETAIL_BACK_KEY) === '1') {
    sessionStorage.removeItem(DETAIL_BACK_KEY)
    router.back()
    return
  }
  router.replace('/')
}

function StrokeText({
  text,
  color = '#fff',
  fontSize,
  fontWeight = 900,
  stroke = true,
  style,
}: {
  text: string
  color?: string
  fontSize: string
  fontWeight?: number
  stroke?: boolean
  style?: CSSProperties
}) {
  return (
    <span
      style={{
        color,
        fontSize,
        fontWeight,
        fontFamily: 'PingFang SC, PingFang TC, sans-serif',
        ...(stroke
          ? {
              WebkitTextStroke: '2px #000',
              WebkitTextFillColor: color,
              paintOrder: 'stroke fill',
            }
          : null),
        lineHeight: 1,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {text}
    </span>
  )
}

type KingDetail = {
  box: {
    king_id: number
    name: string
    cover_pic: string
    big_pic: string
    price: number
    discounts_rate: number
    free_lottery_num: number
    commission_rate: number
  }
  pay_price: {
    single_price: number
    dis_single_price: number
    three_price: number
    dis_three_price: number
    ten_price: number
    dis_ten_price: number
  }
  level_prize_list: Array<{
    level_key: number
    level_name: string
    probability: number
    prize_list: KingPrizeCardData[]
  }>
}

type PrizeGroupItem = KingRecordCardData & {
  level: number
  level_name: string
}

type BigKing = {
  uid?: number
  nickname?: string
  total_integral?: number
}

async function fetchApi<T>(path: string, withAuth = false): Promise<{ ok: boolean, data: T | null, msg: string }> {
  const headers: HeadersInit = {}
  if (withAuth) {
    const token = getStoredToken()
    if (token) headers.Authorization = `Bearer ${token}`
  }
  try {
    const res = await fetch(path, { headers, cache: 'no-store' })
    const json = (await res.json()) as ApiResult<T>
    if (json.code !== 0) return { ok: false, data: null, msg: json.msg || '請求失敗' }
    return { ok: true, data: json.data, msg: json.msg }
  } catch {
    return { ok: false, data: null, msg: '網絡異常' }
  }
}

function KingPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const kingId = Number(searchParams.get('box_id') || searchParams.get('king_id') || 0)

  const [detail, setDetail] = useState<KingDetail | null>(null)
  const [bigKing, setBigKing] = useState<BigKing>({})
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [toast, setToast] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [tab, setTab] = useState(0)
  const [rankOpen, setRankOpen] = useState(false)
  const [swiperIndex, setSwiperIndex] = useState(0)

  const [groupList, setGroupList] = useState<PrizeGroupItem[]>([])
  const [groupIndex, setGroupIndex] = useState(0)
  const [records, setRecords] = useState<KingRecordCardData[]>([])
  const [recordPage, setRecordPage] = useState(1)
  const [recordFinished, setRecordFinished] = useState(false)
  const [recordLoading, setRecordLoading] = useState(false) // 首屏/切等级，对齐 listLoading
  const [recordLoadingMore, setRecordLoadingMore] = useState(false) // 加载更多，对齐 listLoadingMore
  const [previewOpen, setPreviewOpen] = useState(false)
  const [rechargeOpen, setRechargeOpen] = useState(false)
  const [previewParams, setPreviewParams] = useState<{ king_id: number, num: number } | null>(null)
  const [animOpen, setAnimOpen] = useState(false)
  const [skipAnim, setSkipAnim] = useState(false)
  const [prizeResult, setPrizeResult] = useState<PayOrderDetail | null>(null)
  const pendingBuyNum = useRef<number | null>(null)
  const recordReqId = useRef(0) // 切等级时丢弃过期的 getPrizeList 响应
  const recordLoadingMoreRef = useRef(false)
  const recordTabsRef = useRef<HTMLDivElement>(null) // 等级条横向滚动容器
  const recordTabBtnRefs = useRef<Array<HTMLButtonElement | null>>([])
  const RECORD_MAX_PAGE = 3 // 对齐旧 useScrollList maxPage: 3

  const unit = '水晶'
  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(''), 1800)
  }, [])

  const showPrizeList = useMemo(
    () => (detail?.level_prize_list ?? []).filter(item => Number(item.probability) > 0),
    [detail],
  )

  const swiperList = useMemo(() => {
    const list = (detail?.level_prize_list ?? []).flatMap(item => item.prize_list).slice(0, 8)
    return [...list].sort(() => Math.random() - 0.5)
  }, [detail])

  const loadDetail = useCallback(async () => {
    if (kingId < 1) {
      setErrorMsg('參數錯誤')
      setLoading(false)
      return
    }
    const res = await fetchApi<KingDetail>(`/api/client/king/detail?king_id=${kingId}`, true)
    if (!res.ok || !res.data) {
      setErrorMsg(res.msg || '加載失敗')
      setLoading(false)
      return
    }
    setDetail(res.data)
    setLoading(false)
  }, [kingId])

  const loadRanking = useCallback(async () => {
    if (kingId < 1) return
    const res = await fetchApi<{ big_king: BigKing }>(
      `/api/client/king/ranking?king_id=${kingId}&page=1&page_size=20`,
      true,
    )
    if (res.ok && res.data) setBigKing(res.data.big_king || {})
  }, [kingId])

  const loadGroups = useCallback(async () => {
    const res = await fetchApi<PrizeGroupItem[]>(`/api/client/king/getPrizeGroupList?king_id=${kingId}`)
    if (!res.ok || !res.data) {
      setGroupList([])
      setGroupIndex(0)
      setRecordLoading(false) // 分组失败结束加载，避免空转
      return
    }
    if (res.data.length === 0) {
      setGroupList([])
      setGroupIndex(0)
      setRecordLoading(false) // 无等级可筛时出空态
      return
    }
    setGroupList(res.data)
    // 对齐旧版：刷新分组不强制回到 0，仅越界时回退
    setGroupIndex(prev => (prev >= 0 && prev < res.data!.length ? prev : 0))
  }, [kingId])

  const loadRecords = useCallback(async (page: number, level: number, replace: boolean) => {
    // 加载更多才挡并发；切等级/首屏 replace 必须能打断旧请求
    if (!replace && recordLoadingMoreRef.current) return
    if (replace) {
      setRecords([])
      setRecordPage(1)
      setRecordFinished(false)
      setRecordLoadingMore(false)
      recordLoadingMoreRef.current = false
      setRecordLoading(true)
    }
    else {
      recordLoadingMoreRef.current = true
      setRecordLoadingMore(true)
    }
    const reqId = ++recordReqId.current
    const res = await fetchApi<{ total: number, list: KingRecordCardData[] }>(
      `/api/client/king/getPrizeList?king_id=${kingId}&page=${page}&page_size=20&level=${level}`,
    )
    if (reqId !== recordReqId.current) return // 过期响应丢弃
    setRecordLoading(false)
    setRecordLoadingMore(false)
    recordLoadingMoreRef.current = false
    if (!res.ok || !res.data) return
    setRecords(prev => (replace ? res.data!.list : [...prev, ...res.data!.list]))
    setRecordPage(page)
    const shortPage = res.data.list.length < 20
    const hitTotal = page * 20 >= res.data.total
    const hitMaxPage = page >= RECORD_MAX_PAGE
    setRecordFinished(shortPage || hitTotal || hitMaxPage)
  }, [kingId])

  useEffect(() => {
    void loadDetail()
    void loadRanking()
  }, [loadDetail, loadRanking])

  useEffect(() => {
    if (swiperList.length <= 1) return
    const timer = window.setInterval(() => {
      setSwiperIndex(i => (i + 1) % swiperList.length)
    }, 4000)
    return () => window.clearInterval(timer)
  }, [swiperList.length])

  async function handleRecordTab() {
    setTab(1)
    // 立刻出加载中，避免等 getPrizeGroupList 期间先闪「暫無數據」
    setRecords([])
    setRecordPage(1)
    setRecordFinished(false)
    setRecordLoadingMore(false)
    recordLoadingMoreRef.current = false
    setRecordLoading(true)
    // 对齐旧 handleActiveTab(1)：每次进入都重拉等级分组
    await loadGroups()
  }

  function handleGroupTabClick(idx: number) {
    if (idx === groupIndex) return
    // 对齐旧 listReload：切等级同步清空并进入加载态
    setRecords([])
    setRecordPage(1)
    setRecordFinished(false)
    setRecordLoadingMore(false)
    recordLoadingMoreRef.current = false
    setRecordLoading(true)
    setGroupIndex(idx)
  }

  useEffect(() => {
    if (tab !== 1 || groupList.length === 0) return
    const level = groupList[groupIndex]?.level ?? -1
    void loadRecords(1, level, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅在切 tab / 等级时重载
  }, [tab, groupIndex, groupList])

  // 对齐旧 custom-tabs tabsAnimation：选中项滚到可视区中部
  useEffect(() => {
    if (tab !== 1) return
    const container = recordTabsRef.current
    const btn = recordTabBtnRefs.current[groupIndex]
    if (!container || !btn) return
    const cRect = container.getBoundingClientRect()
    const bRect = btn.getBoundingClientRect()
    const next = container.scrollLeft + (bRect.left - cRect.left) - cRect.width / 2 + bRect.width / 2
    container.scrollTo({ left: Math.max(0, next), behavior: 'smooth' })
  }, [tab, groupIndex, groupList.length])

  function handleScrollLoadMore(e: UIEvent<HTMLDivElement>) {
    if (tab !== 1 || recordFinished || recordLoading || recordLoadingMoreRef.current) return
    if (recordPage >= RECORD_MAX_PAGE) return
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight > 80) return
    const level = groupList[groupIndex]?.level ?? -1
    void loadRecords(recordPage + 1, level, false)
  }

  function startPreview(num: number) {
    if (kingId < 1) return
    setPreviewParams({ king_id: kingId, num })
    setPreviewOpen(true)
  }

  function handleBuy(num: number) {
    if (!getStoredToken()) {
      pendingBuyNum.current = num
      setLoginOpen(true)
      return
    }
    startPreview(num)
  }

  async function refreshAfterPay() {
    try {
      await Promise.all([loadDetail(), loadRanking()])
      // 对齐旧版支付成功：在纪录 Tab 时重拉分组（effect 会跟着重载列表）
      if (tab === 1) await loadGroups()
    }
    catch {
      // 刷新失败不打断动画
    }
  }

  const pageStyle: CSSProperties = {
    minHeight: '100%',
    backgroundImage: 'url(/static/images/boundless-bg.png)',
    backgroundSize: '100% 100%',
    backgroundRepeat: 'no-repeat',
  }

  if (loading) {
    return <div style={{ ...pageStyle, padding: 40, textAlign: 'center' }}>加載中…</div>
  }

  if (errorMsg || !detail) {
    return (
      <div style={{ ...pageStyle, padding: 40, textAlign: 'center' }}>
        <div style={{ marginBottom: 16 }}>{errorMsg || '加載失敗'}</div>
        <button type="button" onClick={() => handleDetailBack(router)}>
          返回
        </button>
      </div>
    )
  }

  const currentSwiper = swiperList[swiperIndex]

  return (
    <div className="hx-shell" style={pageStyle}>
      <div style={{ position: 'fixed', left: 0, top: 0, zIndex: 20, width: '100%' }}>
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
          }}
        >
          <button
            type="button"
            onClick={() => handleDetailBack(router)}
            style={{ appearance: 'none', border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}>
              <img src="/static/images/custom-back.png" alt="返回" style={{ width: r(60), height: r(60) }} />
              <StrokeText text="返回" fontSize={r(22)} fontWeight={600} />
            </div>
          </button>
          <button
            type="button"
            onClick={() => showToast('規則說明尚未接入')}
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
              <img src="/static/images/custom-xy.png" alt="規則" style={{ width: r(60), height: r(60) }} />
              <StrokeText text="規則" fontSize={r(22)} fontWeight={600} />
            </div>
          </button>
          <button
            type="button"
            onClick={() => router.push('/bag')}
            style={{ appearance: 'none', border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}>
              <img src="/static/images/custom-bag.png" alt="賞袋" style={{ width: r(60), height: r(60) }} />
              <StrokeText text="賞袋" fontSize={r(22)} fontWeight={600} />
            </div>
          </button>
        </div>
      </div>

      <div
        className="hx-scroll"
        style={{ padding: `${r(140)} 0 ${r(280)}`, position: 'relative' }}
        onScroll={handleScrollLoadMore}
      >
        <div style={{ position: 'relative' }}>
          <div
            style={{
              position: 'relative',
              margin: '0 auto',
              boxSizing: 'border-box',
              height: r(115),
              width: r(639),
              maxWidth: '94%',
              display: 'flex',
              alignItems: 'center',
              paddingLeft: r(140),
              paddingRight: r(60),
              paddingTop: r(10),
              backgroundImage: 'url(/static/images/king-header.png)',
              backgroundSize: '100% 100%',
            }}
          >
            {bigKing.uid
              ? (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '1px', minWidth: 0 }}>
                    <StrokeText
                      text={`當前魔王：${bigKing.nickname || ''}`}
                      fontSize={r(24)}
                      fontWeight={700}
                      style={{
                        display: 'block',
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        fontFamily: "'Source Han Sans CN', sans-serif",
                      }}
                    />
                    <StrokeText
                      text={`纍計收益：${bigKing.total_integral ?? 0}`}
                      color="#FFED61"
                      fontSize={r(20)}
                      fontWeight={700}
                      style={{
                        display: 'block',
                        fontFamily: "'Source Han Sans CN', sans-serif",
                      }}
                    />
                  </div>
                )
              : (
                  <div style={{ flex: 1 }}>
                    <StrokeText text="暫無魔王" fontSize={r(24)} fontWeight={700} />
                  </div>
                )}
            {/* 对齐旧版 h42rpx w108rpx + vip-btn-1.png，无额外描边/阴影 */}
            <button
              type="button"
              onClick={() => setRankOpen(true)}
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: r(42),
                width: r(108),
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <img
                src="/static/images/vip-btn-1.png"
                alt=""
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
              />
              <span style={{ position: 'relative', fontSize: r(22), fontWeight: 900, color: '#000', lineHeight: 1, textAlign: 'center' }}>
                查看
              </span>
            </button>
          </div>

          <div style={{ width: '100%', paddingBottom: r(24) }}>
            {/* 375 下 262.5×113.4（70% × 324rpx×0.7），对齐旧侧滑视觉尺寸 */}
            <div style={{ width: '70%', height: r(227), margin: '0 auto', position: 'relative' }}>
              <img
                src={currentSwiper?.cover_pic || detail.box.cover_pic}
                alt={currentSwiper?.name || detail.box.name}
                style={{
                  width: '100%',
                  height: '100%',
                  maxWidth: 'none',
                  objectFit: 'contain',
                  objectPosition: 'center',
                  display: 'block',
                }}
              />
            </div>
            <img
              src="/static/images/boundless-base.png"
              alt=""
              style={{ display: 'block', margin: `${r(-24)} auto 0`, height: r(115), width: r(324) }}
            />
          </div>
        </div>

        <div style={{ boxSizing: 'border-box', width: '100%', padding: `0 ${r(24)} ${r(24)}` }}>
          <div style={{ position: 'relative', zIndex: 0, height: r(155), marginBottom: r(-52) }}>
            <TabImage
              active={tab === 0}
              activeSrc="/static/images/limited-tab-1-a.png"
              idleSrc="/static/images/limited-tab-1.png"
              side="left"
              onClick={() => setTab(0)}
            />
            <TabImage
              active={tab === 1}
              activeSrc="/static/images/limited-tab-2-a.png"
              idleSrc="/static/images/limited-tab-2.png"
              side="right"
              onClick={() => void handleRecordTab()}
            />
          </div>

          <div
            style={{
              position: 'relative',
              boxSizing: 'border-box',
              minHeight: '35vh',
              overflow: 'hidden',
              borderRadius: 30,
              background: '#FFFDED',
              padding: `${r(10)} ${r(6)}`,
              border: '2px solid #000',
            }}
          >
            {tab === 0
              ? showPrizeList.map((item) => {
                  const theme = getLevelConfig('BOUNDLESS', item.level_key)?.theme || '#000'
                  return (
                    <div key={item.level_key} style={{ padding: `0 ${r(24)} ${r(40)}` }}>
                      <div style={{ position: 'relative', margin: `${r(40)} 0` }}>
                        <div
                          style={{
                            position: 'absolute',
                            top: '50%',
                            width: '100%',
                            height: '100%',
                            opacity: 0.3,
                            transform: 'translateY(-50%) rotate(180deg)',
                            background: `repeating-linear-gradient(110deg, ${theme} 6px, ${theme} 12px, transparent 13px, transparent 18px)`,
                          }}
                        />
                        <div style={{ width: 'fit-content', transform: 'skewX(-20deg)', backgroundColor: theme }}>
                          <div style={{ position: 'relative', transform: 'skewX(20deg)' }}>
                            <div
                              style={{
                                position: 'absolute',
                                left: 0,
                                top: '50%',
                                width: r(50),
                                height: r(50),
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                transform: 'translateY(-50%)',
                              }}
                            >
                              {/* 对齐旧版 rotate-60deg 主题色块 + rotate-45deg 黑块 */}
                              <div
                                style={{
                                  position: 'absolute',
                                  left: 0,
                                  top: 0,
                                  width: '100%',
                                  height: '100%',
                                  transform: 'rotate(60deg)',
                                  backgroundColor: theme,
                                }}
                              />
                              <div
                                style={{
                                  position: 'absolute',
                                  left: 0,
                                  top: 0,
                                  width: '100%',
                                  height: '100%',
                                  transform: 'rotate(45deg)',
                                  backgroundColor: '#000',
                                }}
                              />
                              <CustomLevel mode="BOUNDLESS" level={item.level_key} size="26rpx" />
                            </div>
                            <div
                              style={{
                                marginLeft: r(80),
                                marginRight: r(14),
                                fontSize: r(22),
                                fontStyle: 'italic',
                                color: '#000',
                              }}
                            >
                              {`概率 ${item.probability} %`}
                            </div>
                          </div>
                        </div>
                      </div>
                      {/* 对齐旧版 grid-cols-3 gap-20rpx；minmax(0,1fr) 防止子项撑破列宽 */}
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                          gap: r(20),
                          alignItems: 'start',
                        }}
                      >
                        {item.prize_list.map(prize => (
                          <KingPrizeCard
                            key={prize.king_prize_id ?? `${prize.name}-${prize.level}`}
                            data={prize}
                            showProbability
                            showPrice={prize.goods_type !== 4}
                            unit={unit}
                            levelSize={10}
                          />
                        ))}
                      </div>
                    </div>
                  )
                })
              : (
                  <div>
                    <div
                      ref={recordTabsRef}
                      style={{
                        position: 'sticky',
                        top: 0,
                        zIndex: 1,
                        background: '#FFFDED',
                        padding: `0 ${r(24)}`,
                        display: 'flex',
                        gap: 12, // 对齐旧 custom-tabs 默认 gap: 12px
                        overflowX: 'auto',
                      }}
                    >
                      {groupList.map((g, idx) => {
                        const isActive = groupIndex === idx
                        return (
                          <button
                            key={`${g.level}-${idx}`}
                            ref={(el) => { recordTabBtnRefs.current[idx] = el }}
                            type="button"
                            onClick={() => handleGroupTabClick(idx)}
                            className={isActive ? undefined : recordTabsStyles.inactive}
                            style={{
                              appearance: 'none',
                              border: 'none',
                              background: 'transparent',
                              padding: `${r(14)} ${r(20)}`,
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            <CustomLevel mode="BOUNDLESS" level={g.level} size="26rpx" />
                          </button>
                        )
                      })}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: r(20), padding: r(10) }}>
                      {records.map((item, index) => (
                        <KingRecordCard
                          key={`${item.create_time}-${item.name}-${index}`}
                          data={item}
                          isFirst={index === 0}
                        />
                      ))}
                      {/* 对齐旧 custom-loading：黄环 + 加載中 */}
                      {recordLoading && (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            paddingTop: r(160),
                            paddingBottom: r(40),
                          }}
                        >
                          <div
                            aria-hidden
                            style={{
                              width: r(32),
                              height: r(32),
                              boxSizing: 'border-box',
                              borderRadius: '50%',
                              border: '3px solid rgba(255, 232, 9, 0.25)',
                              borderTopColor: '#FFE809',
                              animation: 'hx-king-record-spin 0.8s linear infinite',
                            }}
                          />
                          <div style={{ marginTop: r(20), color: '#666666', fontSize: r(24) }}>加載中</div>
                          <style>{`@keyframes hx-king-record-spin { to { transform: rotate(360deg); } }`}</style>
                        </div>
                      )}
                      {/* 对齐旧 custom-nodata */}
                      {!recordLoading && records.length === 0 && (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            paddingTop: r(160),
                            paddingBottom: r(40),
                            gap: r(16),
                          }}
                        >
                          <img
                            src="/static/images/custom-empty.png"
                            alt=""
                            style={{ width: r(320), height: r(320), display: 'block', objectFit: 'contain' }}
                          />
                          <div style={{ color: '#939393', fontSize: r(24), marginTop: r(20) }}>暫無數據</div>
                        </div>
                      )}
                      {/* 对齐旧 custom-loadmore */}
                      {recordLoadingMore && (
                        <div style={{ textAlign: 'center', padding: r(16), color: '#888', fontSize: r(22) }}>加載中</div>
                      )}
                      {!recordLoading && !recordLoadingMore && recordFinished && records.length > 0 && (
                        <div style={{ textAlign: 'center', padding: r(12), color: '#999', fontSize: r(20) }}>已全部加載</div>
                      )}
                    </div>
                  </div>
                )}
          </div>
        </div>
      </div>

      <div style={{ position: 'fixed', left: 0, bottom: 0, zIndex: 10, width: '100%' }}>
        <div style={{ position: 'relative', marginBottom: r(20) }}>
          <WelfareTask mode="KING" onToast={showToast} />
        </div>
        <div style={{ position: 'relative', boxSizing: 'border-box', minHeight: r(149), width: '100%', overflow: 'hidden', padding: r(20) }}>
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: '50%',
              width: '95%',
              height: '200%',
              background: 'linear-gradient(180deg, #ffea4b 0%, #ffd54b 100%)',
              borderRadius: '16px 16px 0 0',
              transform: 'perspective(1000px) rotateX(40deg) translateX(-50%)',
              transformOrigin: 'top left',
            }}
          />
          <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-evenly' }}>
            {[
              // 对齐旧 king/index.vue buyButtonList：绿钮×2 + 红角钮十连
              { label: '單抽', num: 1, price: detail.pay_price.dis_single_price || detail.pay_price.single_price, bg: '/static/images/limited-buy-btn-1.png', tall: false },
              { label: '三連抽', num: 3, price: detail.pay_price.dis_three_price || detail.pay_price.three_price, bg: '/static/images/limited-buy-btn-1.png', tall: false },
              { label: '十連抽', num: 10, price: detail.pay_price.dis_ten_price || detail.pay_price.ten_price, bg: '/static/images/king-btn-30.png', tall: true },
            ].map(btn => (
              <button
                key={btn.label}
                type="button"
                onClick={() => handleBuy(btn.num)}
                style={{
                  position: 'relative',
                  boxSizing: 'border-box',
                  height: btn.tall ? r(114) : r(104),
                  width: r(210),
                  appearance: 'none',
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <img
                  src={btn.bg}
                  alt=""
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'fill',
                    pointerEvents: 'none',
                  }}
                />
                {/* 对齐旧版：上白描边标题、下黑字价格，垂直偏下 */}
                <div
                  style={{
                    position: 'relative',
                    boxSizing: 'border-box',
                    height: '100%',
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: r(10),
                    paddingBottom: r(24),
                  }}
                >
                  <StrokeText text={btn.label} fontSize={r(30)} fontWeight={900} />
                  <span style={{ fontSize: r(18), fontWeight: 600, color: '#000', lineHeight: 1, whiteSpace: 'nowrap' }}>
                    {`${btn.price} ${unit}`}
                  </span>
                </div>
              </button>
            ))}
          </div>
          {detail.box.free_lottery_num > 0 && (
            <div style={{ position: 'relative', paddingBottom: r(20), textAlign: 'center', fontSize: r(20), fontWeight: 600, color: '#000' }}>
              {`- 可用免費抽數${detail.box.free_lottery_num} -`}
            </div>
          )}
        </div>
      </div>

      <KingRankModal open={rankOpen} kingId={kingId} onClose={() => setRankOpen(false)} />

      <LimitedPreviewModal
        open={previewOpen}
        mode="KING"
        params={previewParams}
        unit={unit}
        onClose={() => setPreviewOpen(false)}
        onNeedLogin={() => setLoginOpen(true)}
        onNeedRecharge={() => setRechargeOpen(true)}
        onToast={showToast}
        onFail={() => {
          setAnimOpen(false)
          setPrizeResult(null)
        }}
        onSuccess={(result, meta) => {
          setSkipAnim(meta.skipAnimation)
          setPrizeResult(result)
          setAnimOpen(true)
          void refreshAfterPay()
        }}
      />

      <RechargeModal
        open={rechargeOpen}
        unit={unit}
        onClose={() => setRechargeOpen(false)}
        onNeedLogin={() => {
          setRechargeOpen(false)
          setLoginOpen(true)
        }}
        onToast={showToast}
      />

      <OpenAnimation
        open={animOpen}
        mode="KING"
        welfareMode="BOUNDLESS" // 对齐旧 king 动画 mode=BOUNDLESS，福利 playType=1
        prize={prizeResult}
        levelPrizeList={detail?.level_prize_list ?? []}
        skipAnimation={skipAnim}
        onToast={showToast}
        onClose={() => {
          setAnimOpen(false)
          setPrizeResult(null)
        }}
        onAgain={() => {
          setAnimOpen(false)
          setPrizeResult(null)
          if (previewParams) setPreviewOpen(true)
        }}
      />

      <LoginModal
        open={loginOpen}
        onClose={() => {
          setLoginOpen(false)
          pendingBuyNum.current = null
        }}
        onLoggedIn={() => {
          setLoginOpen(false)
          void loadDetail()
          void loadRanking()
          const num = pendingBuyNum.current
          pendingBuyNum.current = null
          if (num !== null) startPreview(num)
        }}
      />
      {toast && (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            top: '45%',
            zIndex: 100,
            transform: 'translate(-50%, -50%)',
            background: 'rgba(0,0,0,0.78)',
            color: '#fff',
            padding: `${r(16)} ${r(28)}`,
            borderRadius: r(12),
            fontSize: r(26),
            whiteSpace: 'nowrap',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  )
}

function TabImage({
  active,
  activeSrc,
  idleSrc,
  side,
  onClick,
}: {
  active: boolean
  activeSrc: string
  idleSrc: string
  side: 'left' | 'right'
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        position: 'absolute',
        bottom: 0,
        [side]: 0,
        appearance: 'none',
        border: 'none',
        background: 'transparent',
        padding: 0,
        cursor: 'pointer',
      }}
    >
      <img
        src={activeSrc}
        alt=""
        style={{
          position: 'absolute',
          bottom: 0,
          [side]: 0,
          zIndex: 1,
          height: r(155),
          width: r(387),
          opacity: active ? 1 : 0,
          transition: 'opacity 0.2s',
        }}
      />
      <img
        src={idleSrc}
        alt=""
        style={{ height: r(143), width: r(511), opacity: active ? 0 : 1 }}
      />
    </button>
  )
}

export function KingPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: 'center' }}>加載中…</div>}>
      <KingPageInner />
    </Suspense>
  )
}
