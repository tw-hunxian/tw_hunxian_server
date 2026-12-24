'use client'

import type { CSSProperties } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { KingRecordCard, type KingRecordCardData } from '@/components/king/record-card'
import { CustomLevel } from '@/components/level/custom-level'
import { LimitedPreviewModal, type PayOrderDetail } from '@/components/pay/preview-modal'
import { RechargeModal } from '@/components/pay/recharge-modal'
import { OpenAnimation } from '@/components/play/open-animation'
import { StagesPrizeCard, type StagesPrizeCardData } from '@/components/stages/prize-card'
import { WelfareTask } from '@/components/welfare/welfare-task'
import { getLevelConfig } from '@/config/level'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

// 对齐旧 custom-text-stroke：白字 + 2px 黑描边（底层描边 / 上层实心）
function StrokeLabel({
  text,
  fontSize,
  fontWeight = 600,
  style,
}: {
  text: string
  fontSize: string
  fontWeight?: number
  style?: CSSProperties
}) {
  const textStyle: CSSProperties = {
    fontFamily: 'PingFang TC, PingFang SC, sans-serif',
    fontSize,
    fontWeight,
    lineHeight: 1,
    whiteSpace: 'nowrap',
  }
  return (
    <span style={{ position: 'relative', display: 'inline-grid', ...style }}>
      <span
        aria-hidden
        style={{
          ...textStyle,
          gridArea: '1 / 1',
          color: 'transparent',
          WebkitTextStroke: '2px #000',
          paintOrder: 'stroke fill',
          pointerEvents: 'none',
        }}
      >
        {text}
      </span>
      <span style={{ ...textStyle, gridArea: '1 / 1', position: 'relative', zIndex: 1, color: '#fff' }}>
        {text}
      </span>
    </span>
  )
}

type BarrierBrief = { barrier_num: number, stages_barrier_id: number }

type BarrierDetail = {
  stages: {
    stages_id: number
    name: string
    cover_pic: string
    price: number
    free_lottery_num: number
  }
  pay_price: {
    single_price: number
    three_price: number
    ten_price: number
  }
  level_prize_list: Array<{
    level_key: number
    level_name: string
    probability: number
    prize_list: StagesPrizeCardData[]
  }>
}

type PrizeGroupItem = KingRecordCardData & {
  level: number
  level_name: string
  stages_order_id?: number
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
  }
  catch {
    return { ok: false, data: null, msg: '網絡異常' }
  }
}

function boxNum(num: number) {
  return Number(num) < 10 ? `0${num}` : String(num)
}

function parseBarrierList(raw: string | null): BarrierBrief[] {
  if (!raw) return []
  try {
    const arr = JSON.parse(raw) as unknown
    if (!Array.isArray(arr)) return []
    return arr
      .map((item) => {
        const o = item as BarrierBrief
        return {
          barrier_num: Number(o.barrier_num),
          stages_barrier_id: Number(o.stages_barrier_id),
        }
      })
      .filter(i => i.barrier_num > 0 && i.stages_barrier_id > 0)
      .sort((a, b) => a.barrier_num - b.barrier_num)
  }
  catch {
    return []
  }
}

function StagesDetailInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialBarrierId = Number(searchParams.get('stages_barrier_id') || 0)
  const initialBarrierNum = Number(searchParams.get('barrier_num') || 0)
  const initialList = useMemo(() => parseBarrierList(searchParams.get('barrier_list')), [searchParams])

  const [stagesBarrierId, setStagesBarrierId] = useState(initialBarrierId)
  const [barrierNum, setBarrierNum] = useState(initialBarrierNum)
  const [barrierList] = useState<BarrierBrief[]>(initialList)

  const [detail, setDetail] = useState<BarrierDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [toast, setToast] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [tab, setTab] = useState(0)
  const [swiperIndex, setSwiperIndex] = useState(0)
  const [barrierTicket, setBarrierTicket] = useState(0)
  const [nextBarrierTicket, setNextBarrierTicket] = useState(0)

  const [groupList, setGroupList] = useState<PrizeGroupItem[]>([])
  const [previewOpen, setPreviewOpen] = useState(false)
  const [rechargeOpen, setRechargeOpen] = useState(false)
  const [previewParams, setPreviewParams] = useState<{ stages_barrier_id: number, num: number } | null>(null)
  const [animOpen, setAnimOpen] = useState(false)
  const [skipAnim, setSkipAnim] = useState(false)
  const [prizeResult, setPrizeResult] = useState<PayOrderDetail | null>(null)
  const pendingBuyNum = useRef<number | null>(null)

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
    if (stagesBarrierId < 1) {
      setErrorMsg('參數錯誤')
      setLoading(false)
      return
    }
    const res = await fetchApi<BarrierDetail>(
      `/api/client/stages/barrierDetail?stages_barrier_id=${stagesBarrierId}`,
      true,
    )
    if (!res.ok || !res.data) {
      setErrorMsg(res.msg || '加載失敗')
      setLoading(false)
      return
    }
    setDetail(res.data)
    setLoading(false)
  }, [stagesBarrierId])

  const loadTicket = useCallback(async () => {
    if (!getStoredToken() || stagesBarrierId < 1) return
    const res = await fetchApi<{ barrier_ticket: number, next_barrier_ticket: number }>(
      `/api/client/stages/barrierTicket?stages_barrier_id=${stagesBarrierId}`,
      true,
    )
    if (!res.ok || !res.data) return
    setBarrierTicket(Number(res.data.barrier_ticket ?? 0))
    setNextBarrierTicket(Number(res.data.next_barrier_ticket ?? 0))
  }, [stagesBarrierId])

  const loadGroups = useCallback(async () => {
    const res = await fetchApi<PrizeGroupItem[]>(
      `/api/client/stages/getPrizeGroupList?stages_barrier_id=${stagesBarrierId}`,
    )
    setGroupList(res.ok && res.data ? res.data : [])
  }, [stagesBarrierId])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  useEffect(() => {
    void loadTicket()
  }, [loadTicket])

  useEffect(() => {
    if (swiperList.length <= 1) return
    const timer = window.setInterval(() => {
      setSwiperIndex(i => (i + 1) % swiperList.length)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [swiperList.length])

  function switchBarrier(target: BarrierBrief) {
    setAnimOpen(false)
    setPrizeResult(null)
    setBarrierNum(target.barrier_num)
    setStagesBarrierId(target.stages_barrier_id)
    setBarrierTicket(0)
    setNextBarrierTicket(0)
    setTab(0)
    setLoading(true)
  }

  function handleNextBarrier() {
    const next = barrierList.find(item => item.barrier_num === barrierNum + 1)
    if (next) switchBarrier(next)
  }

  function handleGoFirstBarrier() {
    const first = barrierList.find(item => item.barrier_num === 1) || barrierList[0]
    if (first) switchBarrier(first)
  }

  function startPreview(num: number) {
    if (stagesBarrierId < 1) return
    if (barrierNum > 1 && barrierTicket === 0) {
      showToast('請先獲取關卡門票')
      return
    }
    if (barrierNum > 1 && num > barrierTicket) {
      showToast('通關票不足')
      return
    }
    setPreviewParams({ stages_barrier_id: stagesBarrierId, num })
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
      await loadTicket()
      if (detail?.stages.free_lottery_num) await loadDetail()
      if (tab === 1) await loadGroups()
    }
    catch {
      // 刷新失败不打断动画
    }
  }

  const pageStyle: CSSProperties = {
    minHeight: '100%',
    backgroundImage: 'url(/static/images/stages-detail-bg.png)',
    backgroundSize: '100% 100%',
    backgroundRepeat: 'no-repeat',
    position: 'relative',
  }

  if (loading) {
    return <div className="hx-shell" style={{ ...pageStyle, padding: 40, textAlign: 'center' }}>加載中…</div>
  }

  if (errorMsg || !detail) {
    return (
      <div className="hx-shell" style={{ ...pageStyle, padding: 40, textAlign: 'center' }}>
        <div style={{ marginBottom: 16 }}>{errorMsg || '加載失敗'}</div>
        <button type="button" onClick={() => router.back()}>返回</button>
      </div>
    )
  }

  return (
    <div className="hx-shell" style={pageStyle}>
      {/* 对齐旧版：fixed 顶栏 = safe-area + 导航；内容用 pt-90rpx 让位 */}
      <div style={{ position: 'fixed', left: 0, top: 0, zIndex: 2, width: '100%' }}>
        <div style={{ width: '100%', height: 'env(safe-area-inset-top)' }} />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: r(20),
            padding: `${r(20)} ${r(30)} ${r(10)}`,
            boxSizing: 'border-box',
            fontSize: r(22),
            fontWeight: 600,
          }}
        >
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              appearance: 'none', border: 'none', background: 'transparent',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10), cursor: 'pointer',
            }}
          >
            <img src="/static/images/custom-back.png" alt="" style={{ width: r(60), height: r(60) }} />
            <span style={{ color: '#fff', fontSize: r(22), WebkitTextStroke: '1px #000', paintOrder: 'stroke fill' }}>返回</span>
          </button>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: r(20) }}>
            <button
              type="button"
              onClick={() => showToast('規則說明尚未接入')}
              style={{
                appearance: 'none', border: 'none', background: 'transparent',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10), cursor: 'pointer',
              }}
            >
              <img src="/static/images/custom-xy.png" alt="" style={{ width: r(60), height: r(60) }} />
              <span style={{ color: '#fff', fontSize: r(22), WebkitTextStroke: '1px #000', paintOrder: 'stroke fill' }}>規則</span>
            </button>
            <button
              type="button"
              onClick={() => router.push('/bag')}
              style={{
                appearance: 'none', border: 'none', background: 'transparent',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10), cursor: 'pointer',
              }}
            >
              <img src="/static/images/custom-bag.png" alt="" style={{ width: r(60), height: r(60) }} />
              <span style={{ color: '#fff', fontSize: r(22), WebkitTextStroke: '1px #000', paintOrder: 'stroke fill' }}>賞袋</span>
            </button>
          </div>
        </div>
      </div>

      <div className="hx-scroll" style={{ padding: `${r(90)} 0 ${r(280)}` }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: r(-90) }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: r(16), padding: `${r(26)} 0` }}>
            <span style={{ color: '#FFD54B', fontSize: r(30), fontWeight: 600, WebkitTextStroke: '1px #000', paintOrder: 'stroke fill' }}>
              當前關卡
            </span>
            <span style={{ color: '#FFD54B', fontSize: r(38), fontWeight: 600, WebkitTextStroke: '1px #000', paintOrder: 'stroke fill' }}>
              {boxNum(barrierNum)}
            </span>
          </div>
          {barrierNum > 1 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: r(10),
                borderRadius: 999,
                background: 'rgba(255,255,255,0.5)',
                padding: `${r(10)} ${r(20)}`,
                fontWeight: 600,
                color: '#000',
                fontSize: r(20),
              }}
            >
              <span>通關票</span>
              <span>{barrierTicket}</span>
            </div>
          )}
          <div style={{ position: 'relative', zIndex: 1, width: r(344), height: r(344) }}>
            {swiperList.map((item, index) => (
              <img
                key={`${item.stages_barrier_prize_id ?? index}`}
                src={item.cover_pic}
                alt=""
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  opacity: index === swiperIndex ? 1 : 0,
                  transition: 'opacity 0.8s',
                }}
              />
            ))}
          </div>
          <img
            src="/static/images/stages-detail-base.png"
            alt=""
            style={{ zIndex: 0, width: r(496), height: r(239), marginTop: r(-90) }}
          />
        </div>

        <div style={{ padding: r(24) }}>
          <div style={{ position: 'relative', height: r(137), marginBottom: -2 }}>
            <img
              src={tab === 0 ? '/static/images/stages-tab-2.png' : '/static/images/stages-tab-1.png'}
              alt=""
              style={{
                position: 'absolute',
                bottom: 0,
                zIndex: 0,
                height: r(128),
                width: r(406),
                ...(tab === 0 ? { right: 0 } : { left: 0 }),
              }}
            />
            <img
              src={tab === 0 ? '/static/images/stages-tab-1-a.png' : '/static/images/stages-tab-2-a.png'}
              alt=""
              style={{
                position: 'absolute',
                bottom: 0,
                zIndex: 1,
                width: '100%',
                height: 'auto',
                ...(tab === 0 ? { left: 0 } : { right: 0 }),
              }}
            />
            <div style={{ position: 'absolute', inset: 0, zIndex: 1, display: 'flex' }}>
              <button type="button" style={{ flex: 1, appearance: 'none', border: 'none', background: 'transparent', cursor: 'pointer' }} onClick={() => setTab(0)} aria-label="賞品預覽" />
              <button
                type="button"
                style={{ flex: 1, appearance: 'none', border: 'none', background: 'transparent', cursor: 'pointer' }}
                onClick={() => {
                  setTab(1)
                  void loadGroups()
                }}
                aria-label="抽獎紀錄"
              />
            </div>
          </div>

          <div
            style={{
              boxSizing: 'border-box',
              borderBottomLeftRadius: r(20),
              borderBottomRightRadius: r(20),
              background: '#FFFDF1',
              border: '2px solid #FFD54B',
              minHeight: '30vh',
            }}
          >
            {tab === 0
              ? showPrizeList.map((item) => {
                  const theme = getLevelConfig('STAGES', item.level_key)?.theme || '#000'
                  return (
                    <div key={item.level_key} style={{ padding: `0 ${r(30)} ${r(40)}` }}>
                      <div style={{ position: 'relative', margin: `${r(40)} 0` }}>
                        {/* 对齐旧版 .simple 斜条底纹 */}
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
                              {/* 旧版菱形底：60° 主题色 + 45° 黑底，再叠等级字 */}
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
                            <div style={{ marginLeft: r(80), marginRight: r(14), fontSize: r(22), fontStyle: 'italic', color: '#000' }}>
                              {`概率 ${item.probability}%`}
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
                          <StagesPrizeCard
                            key={prize.stages_barrier_prize_id ?? `${prize.name}-${prize.level}`}
                            data={prize}
                            showProbability
                            showPrice={prize.goods_type !== 4}
                            unit={unit}
                            levelSize={12}
                          />
                        ))}
                      </div>
                    </div>
                  )
                })
              : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: r(20), padding: r(20) }}>
                    {groupList.map((item, index) => (
                      <KingRecordCard
                        key={`${item.stages_order_id ?? index}`}
                        data={item}
                        isFirst={index === 0}
                      />
                    ))}
                    {groupList.length === 0 && (
                      <div style={{ textAlign: 'center', padding: r(40), color: '#939393', fontSize: r(24) }}>暫無數據</div>
                    )}
                  </div>
                )}
          </div>
        </div>
      </div>

      <div style={{ position: 'fixed', left: 0, bottom: 0, zIndex: 1, width: '100%' }}>
        <div style={{ position: 'relative', marginBottom: r(20) }}>
          <WelfareTask mode="STAGES" onToast={showToast} />
        </div>
        <div
          style={{
            width: '100%',
            borderTopLeftRadius: 50,
            borderTopRightRadius: 50,
            background: 'linear-gradient(to top, #ffe55a, #ffee91)',
            borderTop: '1px solid #fff6c3',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ position: 'relative', top: r(-20) }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-evenly' }}>
              {barrierNum === 1
                ? [
                    { num: 1, price: detail.pay_price.single_price, name: '單抽' },
                    { num: 3, price: detail.pay_price.three_price, name: '三連抽' },
                    { num: 10, price: detail.pay_price.ten_price, name: '十連抽' },
                  ].map(btn => (
                    <button
                      key={btn.name}
                      type="button"
                      onClick={() => handleBuy(btn.num)}
                      style={{
                        position: 'relative',
                        boxSizing: 'border-box',
                        height: r(140),
                        flex: 1,
                        padding: 0,
                        margin: 0,
                        appearance: 'none',
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'flex-start',
                        textAlign: 'center',
                      }}
                    >
                      {/* 对齐旧版 image.absolute.inset-0.size-full */}
                      <img
                        src="/static/images/stages-detail-btn.png"
                        alt=""
                        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                      />
                      <StrokeLabel text={btn.name} fontSize={r(30)} style={{ marginTop: r(10) }} />
                      <span style={{ position: 'relative', fontSize: r(24), fontWeight: 600, color: '#000', lineHeight: 1.2 }}>
                        {btn.price}
                        <span style={{ fontSize: r(14) }}>{unit}</span>
                      </span>
                    </button>
                  ))
                : (
                    <>
                      {/* 对齐旧版：h140 w354 + image absolute + text mt-36rpx */}
                      <button
                        type="button"
                        onClick={() => handleBuy(1)}
                        style={{
                          position: 'relative',
                          boxSizing: 'border-box',
                          height: r(140),
                          width: r(354),
                          padding: 0,
                          margin: 0,
                          appearance: 'none',
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'flex-start',
                        }}
                      >
                        <img
                          src="/static/images/stages-long-btn.png"
                          alt=""
                          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
                        />
                        <StrokeLabel text="單抽" fontSize={r(30)} style={{ position: 'relative', zIndex: 1, marginTop: r(36) }} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBuy(barrierTicket > 10 ? 10 : Math.max(1, barrierTicket))}
                        style={{
                          position: 'relative',
                          boxSizing: 'border-box',
                          height: r(140),
                          minWidth: r(354),
                          padding: 0,
                          margin: 0,
                          appearance: 'none',
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'flex-start',
                        }}
                      >
                        <img
                          src="/static/images/stages-long-btn.png"
                          alt=""
                          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
                        />
                        <StrokeLabel
                          text={barrierTicket > 10 ? '十連抽' : '全抽'}
                          fontSize={r(30)}
                          style={{ position: 'relative', zIndex: 1, marginTop: r(36) }}
                        />
                        <div
                          style={{
                            position: 'absolute',
                            left: '50%',
                            top: r(-58),
                            zIndex: 2,
                            width: r(140),
                            height: r(78),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            pointerEvents: 'none',
                          }}
                        >
                          <img
                            src="/static/images/stages-num-tip.png"
                            alt=""
                            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
                          />
                          <span style={{ position: 'relative', marginTop: r(-8), fontSize: r(24), color: '#000' }}>
                            {`數量: ${barrierTicket}`}
                          </span>
                        </div>
                      </button>
                    </>
                  )}
            </div>
            {detail.stages.free_lottery_num > 0 && barrierNum === 1 && (
              <div style={{ textAlign: 'center', fontSize: r(20), fontWeight: 600, color: '#000' }}>
                {`- 可用免費抽數${detail.stages.free_lottery_num} -`}
              </div>
            )}
          </div>
        </div>
      </div>

      <LimitedPreviewModal
        open={previewOpen}
        params={previewParams}
        mode="STAGES"
        barrierNum={barrierNum}
        unit={unit}
        onClose={() => setPreviewOpen(false)}
        onNeedLogin={() => {
          setPreviewOpen(false)
          setLoginOpen(true)
        }}
        onNeedRecharge={() => setRechargeOpen(true)}
        onToast={showToast}
        onSuccess={(detailRes, meta) => {
          setPrizeResult(detailRes)
          setSkipAnim(meta.skipAnimation)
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
        mode="STAGES"
        welfareMode="STAGES"
        levelPrizeList={detail.level_prize_list}
        skipAnimation={skipAnim}
        stagesBarrier={{
          list: barrierList,
          barrierNum,
          ticket: barrierTicket,
          nextTicket: nextBarrierTicket,
        }}
        onClose={() => {
          setAnimOpen(false)
          setPrizeResult(null)
          if (tab === 1) void loadGroups()
        }}
        onAgain={() => {
          setAnimOpen(false)
          if (previewParams) startPreview(previewParams.num)
        }}
        onNextBarrier={handleNextBarrier}
        onGoFirstBarrier={handleGoFirstBarrier}
        onToast={showToast}
      />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          const n = pendingBuyNum.current
          pendingBuyNum.current = null
          if (n) startPreview(n)
          void loadTicket()
        }}
      />

      {toast && (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            top: '40%',
            transform: 'translate(-50%, -50%)',
            zIndex: 1000,
            background: 'rgba(0,0,0,0.78)',
            color: '#fff',
            padding: `${r(20)} ${r(32)}`,
            borderRadius: 8,
            fontSize: r(26),
          }}
        >
          {toast}
        </div>
      )}
    </div>
  )
}

export function StagesDetailPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: 'center' }}>加載中…</div>}>
      <StagesDetailInner />
    </Suspense>
  )
}
