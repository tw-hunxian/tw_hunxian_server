'use client'

import type { CSSProperties, UIEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { KingPrizeCard, type KingPrizeCardData } from '@/components/king/prize-card'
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

type CasingPrizeCardData = KingPrizeCardData & {
  casing_prize_id?: number
  attr_type?: number // 1商品 2箱子
  casing_box_id?: number
}

type CasingDetail = {
  box: {
    casing_id: number
    name: string
    cover_pic: string
    big_pic: string
    price: number
    discounts_rate: number
    free_lottery_num: number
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
    prize_list: CasingPrizeCardData[]
  }>
}

type PrizeGroupItem = KingRecordCardData & {
  level: number
  level_name: string
  casing_order_id?: number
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

function CasingPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const casingId = Number(searchParams.get('box_id') || searchParams.get('casing_id') || 0)

  const [detail, setDetail] = useState<CasingDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [toast, setToast] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [tab, setTab] = useState(0)
  const [swiperIndex, setSwiperIndex] = useState(0)

  const [groupList, setGroupList] = useState<PrizeGroupItem[]>([])
  const [groupIndex, setGroupIndex] = useState(0)
  const [records, setRecords] = useState<KingRecordCardData[]>([])
  const [recordPage, setRecordPage] = useState(1)
  const [recordFinished, setRecordFinished] = useState(false)
  const [recordLoading, setRecordLoading] = useState(false)
  const [recordLoadingMore, setRecordLoadingMore] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [rechargeOpen, setRechargeOpen] = useState(false)
  const [previewParams, setPreviewParams] = useState<{ casing_id: number, num: number } | null>(null)
  const [animOpen, setAnimOpen] = useState(false)
  const [skipAnim, setSkipAnim] = useState(false)
  const [prizeResult, setPrizeResult] = useState<PayOrderDetail | null>(null)
  const pendingBuyNum = useRef<number | null>(null)
  const recordReqId = useRef(0)
  const recordLoadingMoreRef = useRef(false)
  const recordTabsRef = useRef<HTMLDivElement>(null)
  const recordTabBtnRefs = useRef<Array<HTMLButtonElement | null>>([])
  const scaleRef = useRef(0) // 对齐旧 maxId：首屏最大 casing_order_id 作 scale
  const RECORD_MAX_PAGE = 3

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
    // 旧版：仅 attr_type===1 商品进轮播，最多 10
    const list = (detail?.level_prize_list ?? [])
      .flatMap(item => item.prize_list)
      .filter(item => Number((item as CasingPrizeCardData).attr_type ?? 1) === 1)
      .slice(0, 10)
    return [...list].sort(() => Math.random() - 0.5)
  }, [detail])

  const loadDetail = useCallback(async () => {
    if (casingId < 1) {
      setErrorMsg('參數錯誤')
      setLoading(false)
      return
    }
    const res = await fetchApi<CasingDetail>(`/api/client/casing/detail?casing_id=${casingId}`, true)
    if (!res.ok || !res.data) {
      setErrorMsg(res.msg || '加載失敗')
      setLoading(false)
      return
    }
    setDetail(res.data)
    setLoading(false)
  }, [casingId])

  const loadGroups = useCallback(async () => {
    const res = await fetchApi<PrizeGroupItem[]>(`/api/client/casing/getPrizeGroupList?casing_id=${casingId}`)
    if (!res.ok || !res.data) {
      setGroupList([])
      setGroupIndex(0)
      setRecordLoading(false)
      return
    }
    if (res.data.length === 0) {
      setGroupList([])
      setGroupIndex(0)
      setRecordLoading(false)
      return
    }
    setGroupList(res.data)
    setGroupIndex(prev => (prev >= 0 && prev < res.data!.length ? prev : 0))
  }, [casingId])

  const loadRecords = useCallback(async (page: number, level: number, replace: boolean) => {
    if (!replace && recordLoadingMoreRef.current) return
    if (replace) {
      setRecords([])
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
    const res = await fetchApi<{ total: number, list: Array<KingRecordCardData & { casing_order_id?: number }> }>(
      `/api/client/casing/getPrizeList?casing_id=${casingId}&page=${page}&page_size=20&level=${level}${scaleQs}`,
    )
    if (reqId !== recordReqId.current) return
    setRecordLoading(false)
    setRecordLoadingMore(false)
    recordLoadingMoreRef.current = false
    if (!res.ok || !res.data) return
    if (page === 1 && res.data.list.length > 0) {
      // 对齐旧版：首屏记下最大 casing_order_id，后续翻页带 scale
      scaleRef.current = res.data.list.reduce(
        (max, item) => Math.max(max, Number(item.casing_order_id ?? 0)),
        0,
      )
    }
    setRecords(prev => (replace ? res.data!.list : [...prev, ...res.data!.list]))
    setRecordPage(page)
    const shortPage = res.data.list.length < 20
    const hitTotal = page * 20 >= res.data.total
    const hitMaxPage = page >= RECORD_MAX_PAGE
    setRecordFinished(shortPage || hitTotal || hitMaxPage)
  }, [casingId])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  useEffect(() => {
    if (swiperList.length <= 1) return
    const timer = window.setInterval(() => {
      setSwiperIndex(i => (i + 1) % swiperList.length)
    }, 4000)
    return () => window.clearInterval(timer)
  }, [swiperList.length])

  async function handleRecordTab() {
    setTab(1)
    setRecords([])
    setRecordPage(1)
    setRecordFinished(false)
    setRecordLoadingMore(false)
    recordLoadingMoreRef.current = false
    setRecordLoading(true)
    await loadGroups()
  }

  function handleGroupTabClick(idx: number) {
    if (idx === groupIndex) return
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
    if (casingId < 1) return
    setPreviewParams({ casing_id: casingId, num })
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
      await loadDetail()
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
        style={{ padding: `${r(90)} 0 ${r(280)}`, position: 'relative' }}
        onScroll={handleScrollLoadMore}
      >
        <div style={{ position: 'relative', paddingTop: r(20) }}>
          {swiperList.length > 0 && currentSwiper && (
            <div style={{ position: 'relative', margin: `0 auto ${r(70)}`, width: 'fit-content' }}>
              <div
                style={{
                  height: r(60),
                  width: 'fit-content',
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: getLevelConfig('CASING', currentSwiper.level || 0)?.theme || '#000',
                  paddingLeft: r(80),
                  paddingRight: r(60),
                  borderBottom: '2px solid #000',
                  borderRight: '1px solid #000',
                  borderTop: '2px solid #fff',
                  transform: 'skewX(-45deg)',
                }}
              >
                <div style={{ transform: 'skewX(45deg)', fontSize: r(30), fontWeight: 600, lineHeight: 1 }}>
                  {`概率 : ${currentSwiper.probability}%`}
                </div>
              </div>
              <div style={{ position: 'absolute', top: 0, left: r(-35), width: r(70), height: r(70), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div
                  style={{
                    position: 'absolute', inset: 0,
                    transform: 'rotate(60deg)',
                    backgroundColor: getLevelConfig('CASING', currentSwiper.level || 0)?.theme || '#000',
                  }}
                />
                <div style={{ position: 'absolute', inset: 0, transform: 'rotate(45deg)', backgroundColor: '#000' }} />
                <CustomLevel mode="BOUNDLESS" level={currentSwiper.level} size="36rpx" />
              </div>
            </div>
          )}
          {/* 上下间距对齐旧版：等级 mb-24；底座 -mt-24 */}
          <div style={{ width: '100%', paddingBottom: r(24) }}>
            <div style={{ position: 'relative', zIndex: 1, width: '70%', height: r(227), margin: '0 auto' }}>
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
              style={{ display: 'block', margin: `${r(24)} auto 0`, height: r(115), width: r(324), position: 'relative', zIndex: 0 }}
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
              minHeight: '50vh',
              overflow: 'hidden',
              borderRadius: 30,
              background: '#FFFDED',
              padding: `${r(10)} ${r(6)}`,
              border: '2px solid #000',
            }}
          >
            {tab === 0
              ? showPrizeList.map((item) => {
                  const theme = getLevelConfig('CASING', item.level_key)?.theme || '#000'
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
                            key={prize.casing_prize_id ?? `${prize.name}-${prize.level}`}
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
                        gap: r(12),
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
                    <div style={{ display: 'flex', flexDirection: 'column', gap: r(20), padding: `${r(20)} ${r(10)} ${r(10)}` }}>
                      {records.map((item, index) => (
                        <KingRecordCard
                          key={`${item.create_time}-${item.name}-${index}`}
                          data={item}
                          isFirst={index === 0}
                        />
                      ))}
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
                              animation: 'hx-casing-record-spin 0.8s linear infinite',
                            }}
                          />
                          <div style={{ marginTop: r(20), color: '#666666', fontSize: r(24) }}>加載中</div>
                          <style>{`@keyframes hx-casing-record-spin { to { transform: rotate(360deg); } }`}</style>
                        </div>
                      )}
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
          <WelfareTask mode="CASING" onToast={showToast} />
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
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-evenly' }}>
            {[
              { label: '單抽', num: 1, price: detail.pay_price.dis_single_price || detail.pay_price.single_price, bg: '/static/images/limited-buy-btn-1.png' },
              { label: '三連抽', num: 3, price: detail.pay_price.dis_three_price || detail.pay_price.three_price, bg: '/static/images/limited-buy-btn-1.png' },
              { label: '十連抽', num: 10, price: detail.pay_price.dis_ten_price || detail.pay_price.ten_price, bg: '/static/images/limited-buy-btn-2.png' },
            ].map(btn => (
              <button
                key={btn.label}
                type="button"
                onClick={() => handleBuy(btn.num)}
                style={{
                  position: 'relative',
                  boxSizing: 'border-box',
                  height: r(94),
                  width: r(210),
                  appearance: 'none',
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  cursor: 'pointer',
                  flexShrink: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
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
                <div
                  style={{
                    position: 'relative',
                    marginBottom: r(10),
                    whiteSpace: 'nowrap',
                    lineHeight: 1,
                  }}
                >
                  <StrokeText text={btn.label} fontSize={r(30)} fontWeight={900} />
                </div>
                <span style={{ position: 'relative', fontSize: r(18), fontWeight: 600, color: '#000', lineHeight: 1, whiteSpace: 'nowrap' }}>
                  {`${btn.price} ${unit}`}
                </span>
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

      <LimitedPreviewModal
        open={previewOpen}
        mode="CASING"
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
        mode="BOUNDLESS"
        welfareMode="CASING"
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

export function CasingPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: 'center' }}>加載中…</div>}>
      <CasingPageInner />
    </Suspense>
  )
}
