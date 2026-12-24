'use client'

import type { CSSProperties, UIEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { CustomGuide } from '@/components/guide/custom-guide'
import { ChangeBoxModal, type LimitedBoxListItem } from '@/components/limited/change-box'
import { LimitedPrizeCard, type LimitedPrizeCardData } from '@/components/limited/prize-card'
import { LimitedRecordCard, type LimitedRecordCardData } from '@/components/limited/record-card'
import { LimitedPreviewModal, type PayOrderDetail } from '@/components/pay/preview-modal'
import { RechargeModal } from '@/components/pay/recharge-modal'
import { OpenAnimation } from '@/components/play/open-animation'
import { WelfareTask } from '@/components/welfare/welfare-task'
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
  strokeColor = '#000',
  strokeWidth = '2px',
  fontWeight = 900,
  stroke = true,
  style,
}: {
  text: string
  color?: string
  fontSize: string
  strokeColor?: string
  strokeWidth?: string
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
        // 对齐 custom-text-stroke：描边后仍用实心字色填充，避免整块发黑
        ...(stroke
          ? {
              WebkitTextStroke: `${strokeWidth} ${strokeColor}`,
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

type LimitedDetail = {
  box: {
    limited_id: number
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
    prize_list: LimitedPrizeCardData[]
  }>
}

type LimitedBoxDetail = {
  box: {
    box_num: number
    total_box_num: number
    total_num: number
    stock: number
    prev_limited_box_id: number
    next_limited_box_id: number
    limited_box_id: number
    limited_id: number
    is_finish: number
  }
  prize_list: Array<{
    level_key: number
    level_name: string
    probability: number
    prize_list: LimitedPrizeCardData[]
  }>
}

async function fetchApi<T>(path: string): Promise<{ ok: boolean, data: T | null, msg: string }> {
  const res = await fetch(path, { cache: 'no-store' })
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, data: body.code === 0 ? body.data : null, msg: body.msg }
}

function flattenPrizes(
  groups: Array<{ prize_list: LimitedPrizeCardData[] }> | undefined,
): LimitedPrizeCardData[] {
  if (!groups?.length) return []
  const list = groups.filter(g => g.prize_list?.length).flatMap(g => g.prize_list)
  // 对齐旧版：等级 ≤12 按剩余库存重算展示概率
  const target = list.filter(item => Number(item.level) <= 12)
  const totalStock = target.reduce((sum, item) => sum + Number(item.stock || 0), 0)
  if (totalStock <= 0) {
    list.forEach((item) => {
      item.probability = 0
    })
    return list
  }
  const unit = 100 / totalStock
  let total = 0
  let minLevelPrize: LimitedPrizeCardData | undefined
  target.forEach((item) => {
    if (!minLevelPrize || Number(item.level) < Number(minLevelPrize.level)) minLevelPrize = item
    const probability = Math.trunc(unit * Number(item.stock || 0) * 1000)
    item.probability = probability / 1000
    total += probability
  })
  const diff = 100000 - total
  if (minLevelPrize && diff > 0) {
    minLevelPrize.probability = (Math.trunc(Number(minLevelPrize.probability) * 1000) + diff) / 1000
  }
  return list
}

function LimitedPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const limitedId = Number(searchParams.get('box_id') ?? 0)

  const [detail, setDetail] = useState<LimitedDetail | null>(null)
  const [boxes, setBoxes] = useState<LimitedBoxListItem[]>([])
  const [boxDetail, setBoxDetail] = useState<LimitedBoxDetail | null>(null)
  const [currentBoxId, setCurrentBoxId] = useState(0)
  const [tab, setTab] = useState(0)
  const [changeOpen, setChangeOpen] = useState(false)
  const [changeCar, setChangeCar] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [rechargeOpen, setRechargeOpen] = useState(false)
  const [previewParams, setPreviewParams] = useState<{ limited_box_id: number, num: number, is_all: number } | null>(null)
  const [animOpen, setAnimOpen] = useState(false)
  const [skipAnim, setSkipAnim] = useState(false)
  const [prizeResult, setPrizeResult] = useState<PayOrderDetail | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [recordList, setRecordList] = useState<LimitedRecordCardData[]>([])
  const [recordLoading, setRecordLoading] = useState(false)
  const [recordLoadingMore, setRecordLoadingMore] = useState(false)
  const [recordFinished, setRecordFinished] = useState(false)
  const [recordEmpty, setRecordEmpty] = useState(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingBuyNum = useRef<number | null>(null)
  const recordPageRef = useRef(1)
  const recordScaleRef = useRef(0)
  const recordLoadingRef = useRef(false)
  const unit = '水晶'
  const RECORD_PAGE_SIZE = 20
  const RECORD_MAX_PAGE = 3 // 对齐旧 useScrollList maxPage: 3

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }, [])

  const currentBox = useMemo(() => {
    return boxes.find(b => b.limited_box_id === currentBoxId)
      ?? {
        limited_box_id: 0,
        box_num: boxDetail?.box.box_num ?? 0,
        cover_pic: '',
        stock: boxDetail?.box.stock ?? 0,
        total_num: boxDetail?.box.total_num ?? 0,
        is_finish: boxDetail?.box.is_finish ?? 0,
      }
  }, [boxes, currentBoxId, boxDetail])

  const prizeList = useMemo(() => {
    const fromBox = flattenPrizes(boxDetail?.prize_list)
    if (fromBox.length) return fromBox
    return flattenPrizes(detail?.level_prize_list)
  }, [boxDetail, detail])

  const boxStock = Number(currentBox.stock ?? 0)
  const boxTotal = Number(currentBox.total_num ?? 0)
  const boxNumLabel = Number(currentBox.box_num) < 10
    ? `0${currentBox.box_num}`
    : String(currentBox.box_num)

  const loadDetail = useCallback(async () => {
    if (!limitedId) return
    const res = await fetchApi<LimitedDetail>(`/api/client/limited/detail?limited_id=${limitedId}`)
    if (!res.ok || !res.data) throw new Error(res.msg || '一番賞未上架')
    setDetail(res.data)
  }, [limitedId])

  const loadBoxList = useCallback(async () => {
    if (!limitedId) return [] as LimitedBoxListItem[]
    const res = await fetchApi<LimitedBoxListItem[]>(`/api/client/limited/boxList?limited_id=${limitedId}`)
    if (!res.ok || !res.data) throw new Error(res.msg || '箱子列表失敗')
    setBoxes(res.data)
    return res.data
  }, [limitedId])

  const loadBoxDetail = useCallback(async (limitedBoxId: number) => {
    if (!limitedBoxId) {
      setBoxDetail(null)
      return
    }
    const res = await fetchApi<LimitedBoxDetail>(`/api/client/limited/boxDetail?limited_box_id=${limitedBoxId}`)
    if (!res.ok || !res.data) throw new Error(res.msg || '箱子詳情失敗')
    setBoxDetail(res.data)
  }, [])

  const loadRecords = useCallback(async (opts: {
    limitedBoxId: number
    reset: boolean
  }) => {
    if (!limitedId || !opts.limitedBoxId) return
    if (recordLoadingRef.current) return
    if (!opts.reset && (recordFinished || recordPageRef.current > RECORD_MAX_PAGE)) return

    recordLoadingRef.current = true
    if (opts.reset) {
      setRecordLoading(true)
      recordPageRef.current = 1
      recordScaleRef.current = 0
      setRecordFinished(false)
      setRecordEmpty(false)
    }
    else {
      setRecordLoadingMore(true)
    }

    const page = opts.reset ? 1 : recordPageRef.current
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(RECORD_PAGE_SIZE),
      limited_id: String(limitedId),
      limited_box_id: String(opts.limitedBoxId),
    })
    if (!opts.reset && recordScaleRef.current > 0) {
      params.set('scale', String(recordScaleRef.current))
    }

    try {
      const res = await fetchApi<{ total: number, list: LimitedRecordCardData[] }>(
        `/api/client/limited/getPrizeList?${params}`,
      )
      if (!res.ok || !res.data) throw new Error(res.msg || '紀錄載入失敗')
      const list = res.data.list || []
      if (page === 1) {
        // 对齐旧版：第一页取最大 limited_order_id 作为后续 scale
        recordScaleRef.current = list.reduce((max, item) => Math.max(max, item.limited_order_id), 0)
        setRecordList(list)
        setRecordEmpty(list.length === 0)
      }
      else {
        setRecordList(prev => [...prev, ...list])
      }
      const nextPage = page + 1
      recordPageRef.current = nextPage
      // 无更多或已达 maxPage
      setRecordFinished(list.length < RECORD_PAGE_SIZE || page >= RECORD_MAX_PAGE)
    }
    catch {
      if (opts.reset) {
        setRecordList([])
        setRecordEmpty(true)
      }
      setRecordFinished(true)
    }
    finally {
      recordLoadingRef.current = false
      setRecordLoading(false)
      setRecordLoadingMore(false)
    }
  }, [limitedId, recordFinished])

  const selectBox = useCallback(async (limitedBoxId: number) => {
    setCurrentBoxId(limitedBoxId)
    setChangeCar(false)
    showToast('切換中...')
    try {
      await loadBoxDetail(limitedBoxId)
      setChangeCar(true)
      // 切換箱子後，若在抽賞紀錄 tab 则重载
      if (tab === 1) void loadRecords({ limitedBoxId, reset: true })
    }
    catch (error) {
      setChangeCar(true)
      showToast(error instanceof Error ? error.message : '切換失敗')
    }
  }, [loadBoxDetail, showToast, tab, loadRecords])

  useEffect(() => {
    let cancelled = false
    async function init() {
      if (!limitedId) {
        setErrorMsg('一番賞參數錯誤')
        setLoaded(true)
        return
      }
      try {
        // detail 与 boxList 并行；箱详情等箱列表定下当前箱后再拉
        const [list] = await Promise.all([loadBoxList(), loadDetail()])
        if (cancelled) return
        const first = list.find(item => item.is_finish === 0)?.limited_box_id || list[0]?.limited_box_id || 0
        setCurrentBoxId(first)
        await loadBoxDetail(first)
        if (cancelled) return
        setErrorMsg('')
      }
      catch (error) {
        if (!cancelled) setErrorMsg(error instanceof Error ? error.message : '載入失敗')
      }
      finally {
        if (!cancelled) setLoaded(true)
      }
    }
    void init()
    return () => {
      cancelled = true
    }
  }, [limitedId, loadBoxList, loadDetail, loadBoxDetail])

  function handleChangeBox(type?: 'prev' | 'next') {
    if (type === 'prev' || type === 'next') {
      const index = boxes.findIndex(item => item.limited_box_id === currentBoxId)
      let nextId = 0
      if (type === 'prev' && index > 0) nextId = boxes[index - 1]!.limited_box_id
      else if (type === 'next' && index >= 0 && index < boxes.length - 1) nextId = boxes[index + 1]!.limited_box_id
      if (nextId) void selectBox(nextId)
      else showToast(type === 'prev' ? '已經是最前一箱' : '已經是最後一箱')
      return
    }
    setChangeOpen(true)
  }

  function openBuy(num: number) {
    if (boxStock <= 0) {
      showToast('該箱子內所有賞品已售罄')
      return
    }
    if (num > 0 && num > boxStock) {
      showToast(`剩餘數量不足，剩餘${boxStock}`)
      return
    }
    if (!getStoredToken()) {
      pendingBuyNum.current = num
      setLoginOpen(true)
      return
    }
    startPreview(num)
  }

  function startPreview(num: number) {
    const buyNum = num || boxStock
    setPreviewParams({
      limited_box_id: currentBoxId,
      num: buyNum,
      is_all: num === 0 ? 1 : 0,
    })
    setPreviewOpen(true)
  }

  async function refreshAfterPay() {
    try {
      await Promise.all([loadDetail(), loadBoxList(), loadBoxDetail(currentBoxId)])
      if (tab === 1) void loadRecords({ limitedBoxId: currentBoxId, reset: true })
    }
    catch {
      // 刷新失败不打断动画
    }
  }

  function handleRecordTab() {
    setTab(1)
    void loadRecords({ limitedBoxId: currentBoxId, reset: true })
  }

  function handleScrollLoadMore(e: UIEvent<HTMLDivElement>) {
    if (tab !== 1 || recordFinished || recordLoadingRef.current) return
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) {
      void loadRecords({ limitedBoxId: currentBoxId, reset: false })
    }
  }

  const pageStyle: CSSProperties = {
    position: 'relative',
    minHeight: '100%',
    backgroundColor: '#F9F9EF',
    backgroundImage: 'url(/static/images/limited-bg2.png)',
    backgroundSize: 'cover',
    backgroundRepeat: 'no-repeat',
  }

  const buyButtons = [
    {
      label: '1發',
      num: 1,
      price: detail?.pay_price.dis_single_price || detail?.pay_price.single_price || 0,
      bg: '/static/images/limited-buy-btn-1-new.png',
    },
    {
      label: '3發',
      num: 3,
      price: detail?.pay_price.dis_three_price || detail?.pay_price.three_price || 0,
      bg: '/static/images/limited-buy-btn-1-new.png',
    },
    {
      label: '10發',
      num: 10,
      price: detail?.pay_price.dis_ten_price || detail?.pay_price.ten_price || 0,
      bg: '/static/images/limited-buy-btn-1-new.png',
    },
    {
      label: '全收',
      num: 0,
      price: 0,
      bg: '/static/images/limited-buy-btn-2-new.png',
    },
  ]

  if (!loaded) {
    return <div style={{ ...pageStyle, padding: 40, textAlign: 'center' }}>載入中...</div>
  }

  if (errorMsg) {
    return (
      <div style={{ ...pageStyle, padding: 40, textAlign: 'center' }}>
        <div style={{ marginBottom: 16 }}>{errorMsg}</div>
        <button type="button" onClick={() => handleDetailBack(router)}>
          返回
        </button>
      </div>
    )
  }

  return (
    <div className="hx-shell" style={pageStyle}>
      {/* 对齐旧版：fixed 顶栏 = status-bar + 导航行；背景可透到机台后方 */}
      <div
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          zIndex: 20,
          width: '100%',
        }}
      >
        <div style={{ width: '100%', height: 'env(safe-area-inset-top)' }} />
        <div
          style={{
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: r(20),
            padding: `${r(10)} ${r(30)}`,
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
          <div style={{ boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: r(20) }}>
            <button
              type="button"
              onClick={() => showToast('規則說明尚未接入')}
              style={{ appearance: 'none', border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}>
                <img src="/static/images/custom-xy.png" alt="規則" style={{ width: r(60), height: r(60) }} />
                <StrokeText text="規則" fontSize={r(22)} fontWeight={600} />
              </div>
            </button>
            <button
              type="button"
              data-guide="bag"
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
      </div>

      {/* 对齐旧版 pt-120rpx：不额外加 safe-area，机台黄底可延伸到状态栏后方 */}
      <div className="hx-scroll" style={{ padding: `${r(120)} ${r(0)} ${r(280)}` }} onScroll={handleScrollLoadMore}>
        <div
          className={changeCar ? 'hx-limited-changecar' : undefined}
          style={{ position: 'relative', zIndex: 1, boxSizing: 'border-box', width: '100%', padding: `0 ${r(99)}` }}
        >
          <img src="/static/images/limited-machine-bg.png" alt="" style={{ width: '100%', height: 'auto', display: 'block' }} />
          <img
            src={detail?.box.cover_pic || ''}
            alt={detail?.box.name || ''}
            style={{
              position: 'absolute',
              left: '50%',
              top: '21%',
              width: r(322),
              height: r(322),
              borderRadius: r(14),
              objectFit: 'cover',
              transform: 'translateX(-50%)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: '6%',
              height: r(58),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: r(14),
              background: '#FFEE30',
              padding: `0 ${r(22)}`,
              border: '1px solid #000',
              transform: 'translateX(-50%)',
              whiteSpace: 'nowrap',
            }}
          >
            <StrokeText
              text={`本箱剩餘 ${boxStock} / ${boxTotal}`}
              color="#000"
              fontSize={r(22)}
              fontWeight={600}
              stroke={false}
            />
          </div>
          <div
            style={{
              position: 'absolute',
              right: r(80),
              top: r(100),
              minWidth: r(138),
              height: r(64),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: `0 ${r(8)}`,
            }}
          >
            <img src="/static/images/limited-dhk.png" alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
            <span style={{ position: 'relative', marginBottom: r(12) }}>
              <StrokeText
                text={`第${boxNumLabel}箱/${boxes.length || boxDetail?.box.total_box_num || 0}箱`}
                color="#000"
                fontSize={r(20)}
                fontWeight={600}
                stroke={false}
              />
            </span>
          </div>

          <div
            style={{
              position: 'absolute',
              bottom: '-5%',
              left: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: r(34),
              transform: 'translateX(-50%)',
            }}
          >
            <ChangeBtn bg="/static/images/limited-change-before-new.png" label="上一箱" ml={40} onClick={() => handleChangeBox('prev')} />
            {/* 中间钮切图左侧已有换向图标，文案需 ml-44rpx 避开图标，对齐旧版 */}
            <ChangeBtn bg="/static/images/limited-change-center-new-notext.png" label="換箱" big ml={44} onClick={() => handleChangeBox()} />
            <ChangeBtn bg="/static/images/limited-change-after-new.png" label="下一箱" mr={40} onClick={() => handleChangeBox('next')} />
          </div>
        </div>

        <div style={{ boxSizing: 'border-box', width: '100%', padding: `${r(40)} ${r(24)} ${r(24)}` }}>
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
              onClick={handleRecordTab}
            />
          </div>

          <div
            style={{
              position: 'relative',
              boxSizing: 'border-box',
              minHeight: '50vh',
              borderRadius: 30,
              background: '#FFFDED',
              padding: `${r(10)} ${r(6)}`,
              border: '2px solid #000',
            }}
          >
            {tab === 0
              ? (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      columnGap: r(10),
                      rowGap: r(30),
                      padding: `${r(20)} ${r(10)} ${r(10)}`,
                    }}
                  >
                    {prizeList.map((item, index) => (
                      <LimitedPrizeCard
                        key={`${item.cover_pic}-${index}`}
                        data={item}
                        unit={unit}
                        showPrice={item.goods_type !== 4}
                      />
                    ))}
                    {prizeList.length === 0 && (
                      <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 40, color: '#888' }}>暫無賞品</div>
                    )}
                  </div>
                )
              : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: r(20), padding: r(10) }}>
                    {recordList.map(item => (
                      <LimitedRecordCard key={item.limited_order_id} data={item} />
                    ))}
                    {recordLoading && (
                      <div style={{ textAlign: 'center', padding: r(24), color: '#888', fontSize: r(24) }}>載入中...</div>
                    )}
                    {/* 对齐旧 custom-nodata：空图 + 暫無數據 */}
                    {!recordLoading && recordEmpty && (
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
                          // 对齐旧 wd-status-tip 默认图 160px（750 设计稿 = 320rpx）
                          style={{ width: r(320), height: r(320), display: 'block', objectFit: 'contain' }}
                        />
                        <div style={{ color: '#939393', fontSize: r(24), marginTop: r(20) }}>暫無數據</div>
                      </div>
                    )}
                    {recordLoadingMore && (
                      <div style={{ textAlign: 'center', padding: r(16), color: '#888', fontSize: r(22) }}>載入中...</div>
                    )}
                  </div>
                )}
          </div>
        </div>
      </div>

      <div style={{ position: 'fixed', left: 0, bottom: 0, zIndex: 10, width: '100%' }}>
        {/* 对齐旧 com-welfare-task mode=LIMITED：mx-auto mb-20rpx */}
        <div style={{ position: 'relative', marginBottom: r(20) }}>
          <WelfareTask mode="LIMITED" onToast={showToast} />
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
          <div data-guide="buy" style={{ position: 'relative', display: 'flex', justifyContent: 'space-evenly' }}>
            {buyButtons.map(item => (
              <button
                key={item.label}
                type="button"
                onClick={() => openBuy(item.num)}
                style={{
                  position: 'relative',
                  boxSizing: 'border-box',
                  width: r(192),
                  height: r(94),
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  cursor: 'pointer',
                }}
              >
                <img src={item.bg} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
                <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                  <StrokeText
                    text={item.label}
                    fontSize={r(26)}
                    style={{ position: 'relative', marginBottom: r(10) }}
                  />
                  {item.price !== 0 && (
                    <span style={{ position: 'relative', color: '#000', fontSize: r(22), fontWeight: 600, lineHeight: 1, whiteSpace: 'nowrap' }}>
                      {item.price}
                      {' '}
                      {unit}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <ChangeBoxModal
        open={changeOpen}
        boxes={boxes}
        currentBoxId={currentBoxId}
        onClose={() => setChangeOpen(false)}
        onSelect={(id) => {
          setChangeOpen(false)
          void selectBox(id)
        }}
      />

      <LimitedPreviewModal
        open={previewOpen}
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
        prize={prizeResult}
        skipAnimation={skipAnim}
        onToast={showToast}
        onClose={() => {
          setAnimOpen(false)
          setPrizeResult(null)
        }}
        onAgain={() => {
          setAnimOpen(false)
          setPrizeResult(null)
          if (previewParams) {
            setPreviewOpen(true)
          }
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
          const num = pendingBuyNum.current
          pendingBuyNum.current = null
          if (num !== null) startPreview(num)
        }}
      />

      <CustomGuide mode="LIMITED" />

      {toast && (
        <div className="hx-toast">{toast}</div>
      )}

      <style>
        {`
          .hx-limited-changecar {
            animation: hx-limited-scale-up 0.4s cubic-bezier(0.39, 0.575, 0.565, 1) both;
          }
          @keyframes hx-limited-scale-up {
            0% { transform: scale(0.5); }
            100% { transform: scale(1); }
          }
          .hx-limited-change-btn:active {
            transform: scale(0.95);
          }
        `}
      </style>
    </div>
  )
}

function ChangeBtn({
  bg,
  label,
  onClick,
  big,
  ml,
  mr,
}: {
  bg: string
  label: string
  onClick: () => void
  big?: boolean
  ml?: number
  mr?: number
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="hx-limited-change-btn"
        style={{
        position: 'relative',
        width: big ? r(230) : r(162),
        height: big ? r(87) : r(68),
        border: 'none',
        background: 'transparent',
        padding: 0,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <img src={bg} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      <StrokeText
        text={label}
        color={big ? '#fff' : '#000'}
        strokeColor={big ? '#b83c05' : '#fff'}
        strokeWidth={big ? '4px' : '2px'}
        fontSize={big ? r(38) : r(20)}
        fontWeight={big ? 900 : 600}
        style={{
          position: 'relative',
          marginLeft: ml ? r(ml) : undefined,
          marginRight: mr ? r(mr) : undefined,
          // 中间钮与切图内图标统一：白字 + 棕描边（对齐旧 custom-text-stroke）
          textShadow: big ? '0 2px 0 #b83c05' : undefined,
        }}
      />
    </button>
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
        style={{
          height: r(143),
          width: r(511),
          opacity: active ? 0 : 1,
          display: 'block',
        }}
      />
    </button>
  )
}

export function LimitedPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: 'center' }}>載入中...</div>}>
      <LimitedPageInner />
    </Suspense>
  )
}
