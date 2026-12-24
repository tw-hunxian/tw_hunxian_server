'use client'

import type { CSSProperties, UIEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { COIN_UNIT } from '@/lib/home-mock'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const NAV_HEIGHT = 60
const PAGE_SIZE = 10
const fontOutfit: CSSProperties = { fontFamily: 'var(--font-outfit)' }

const SOURCE_MAP: Record<number, string> = {
  1: '無限賞',
  2: '一番賞',
  5: '闖關賞',
}

const TABS = [
  { name: '進行中', classFrom: '#FFD300', classTo: '#FFB742' },
  { name: '已完成', classFrom: '#FFA600', classTo: '#FFAD42' },
  { name: '未完成', classFrom: '#D3D3D3', classTo: '#CCCCCC' },
] as const

type WishRewardItem = {
  reward_type: number
  reward_coin_type: number
  reward_value: string | number
  num: number
  name?: string
  cover_pic?: string
  recovery_price?: number | string
}

type WishGoodsItem = {
  goods_id: number
  name: string
  cover_pic: string
  recovery_price: number | string
  status: number
}

type WishListItem = {
  master_id: number
  source_id: number
  box_name: string
  box_cover_pic: string
  select_goods_total: number
  light_up_num: number
  goods_list: WishGoodsItem[]
  reward_list: WishRewardItem[]
  reward_sum_text?: string
}

type WishListRes = {
  page: number
  page_size: number
  total: number
  list: WishListItem[]
}

function getCoin(coinType: number) {
  if (coinType === 2) return { name: '積分', icon: '/static/images/monopoly-jl-3.png' }
  if (coinType === 3) return { name: '盲盒幣', icon: '/static/images/monopoly-jl-4.png' }
  return { name: COIN_UNIT, icon: '/static/images/custom-biggold-icon.png' }
}

// 对齐旧 completeText：按首条奖励类型汇总文案
function calcRewardSumText(rewardList: WishRewardItem[], goodsList: WishGoodsItem[]): string {
  if (!rewardList.length) return '0'
  let rewardTotal = 0
  for (const val of rewardList) {
    const num = Number(val.num) || 0
    switch (val.reward_type) {
      case 1:
        rewardTotal += Number(val.recovery_price || 0) * num
        break
      case 2:
        rewardTotal += num
        break
      case 3:
      case 4:
      case 5:
      case 6:
        rewardTotal += Number(val.reward_value || 0) * num
        break
      default:
        break
    }
  }
  rewardTotal = Math.round(rewardTotal)
  const type = rewardList[0]?.reward_type
  if (type === 1) return `${rewardTotal}${getCoin(1).name}的賞品`
  if (type === 2) return `${rewardTotal}張優惠券`
  if (type != null && [3, 4, 5].includes(type)) {
    return `${rewardTotal}${getCoin(type - 2).name}`
  }
  if (type === 6) {
    const goodsTotal = goodsList.reduce((sum, g) => sum + Number(g.recovery_price || 0), 0)
    const result = Math.round((goodsTotal * rewardTotal) / 100)
    return `${result}${getCoin(rewardList[0]?.reward_coin_type ?? 0).name}`
  }
  return String(rewardTotal)
}

function remainingMsToTomorrow(): number {
  const now = Date.now()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(now))
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '00'
  const todayStart = Date.parse(`${get('year')}-${get('month')}-${get('day')}T00:00:00+08:00`)
  return todayStart + 86400000 - now
}

function formatRemain(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n))
  return `${pad(h)}:${pad(m)}:${pad(s)}`
}

function StrokeText({ text, fontSize = r(20) }: { text: string, fontSize?: string }) {
  const textStyle: CSSProperties = { fontSize, fontWeight: 600, lineHeight: 1.2, whiteSpace: 'nowrap' }
  return (
    <span style={{ position: 'relative', display: 'inline-grid' }}>
      <span
        aria-hidden
        style={{
          ...textStyle,
          gridArea: '1 / 1',
          color: 'transparent',
          WebkitTextStroke: '1px #000',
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

function RewardCard({ detail }: { detail: WishRewardItem }) {
  if (detail.reward_type === 1) {
    return (
      <div style={{ boxSizing: 'border-box', flexShrink: 0, overflow: 'hidden', borderRadius: 8, background: '#F8F8F8', padding: 4 }}>
        <img
          src={detail.cover_pic || ''}
          alt=""
          style={{ width: r(172), height: r(172), borderRadius: 8, background: '#E6E9EB', objectFit: 'contain' }}
        />
        <div style={{ width: r(172), paddingTop: 4, fontSize: r(18) }}>
          {detail.name ? <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{detail.name}</div> : null}
          <div style={fontOutfit}>
            {detail.recovery_price}
            {COIN_UNIT}
          </div>
        </div>
      </div>
    )
  }
  if (detail.reward_type === 2) {
    return (
      <div style={{ boxSizing: 'border-box', flexShrink: 0, overflow: 'hidden', borderRadius: 8, background: '#F8F8F8', padding: 4 }}>
        <img
          src="/static/images/custom-coupon.png"
          alt=""
          style={{ width: r(172), height: r(172), borderRadius: 8, background: '#E6E9EB', objectFit: 'contain' }}
        />
        <div style={{ width: r(172), paddingTop: 4, fontSize: r(18) }}>
          {detail.name ? <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{detail.name}</div> : null}
        </div>
      </div>
    )
  }
  if (detail.reward_type === 3 || detail.reward_type === 4 || detail.reward_type === 5) {
    const coin = getCoin(detail.reward_type - 2)
    return (
      <div style={{ boxSizing: 'border-box', flexShrink: 0, overflow: 'hidden', borderRadius: 8, background: '#F8F8F8', padding: 4 }}>
        <img
          src={coin.icon}
          alt=""
          style={{ width: r(172), height: r(172), borderRadius: 8, background: '#E6E9EB', objectFit: 'contain' }}
        />
        <div style={{ width: r(172), paddingTop: 4, fontSize: r(18) }}>
          {detail.name ? <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{detail.name}</div> : null}
          <div style={fontOutfit}>
            {detail.reward_value}
            {coin.name}
          </div>
        </div>
      </div>
    )
  }
  if (detail.reward_type === 6) {
    const coin = getCoin(detail.reward_coin_type)
    return (
      <div style={{ boxSizing: 'border-box', flexShrink: 0, overflow: 'hidden', borderRadius: 8, background: '#F8F8F8', padding: 4 }}>
        <img
          src={coin.icon}
          alt=""
          style={{ width: r(172), height: r(172), borderRadius: 8, background: '#E6E9EB', objectFit: 'contain' }}
        />
        <div style={{ width: r(172), paddingTop: 4, fontSize: r(18) }}>
          <div style={fontOutfit}>
            賞品價值的
            {detail.reward_value}
            %
          </div>
        </div>
      </div>
    )
  }
  return null
}

export function WishOrderPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [tab, setTab] = useState(0)
  const [list, setList] = useState<WishListItem[]>([])
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [page, setPage] = useState(1)
  const [remainMs, setRemainMs] = useState(() => remainingMsToTomorrow())
  const [rewardIdx, setRewardIdx] = useState<Record<number, number>>({})
  const loadingRef = useRef(false)

  useEffect(() => {
    const t = window.setInterval(() => setRemainMs(remainingMsToTomorrow()), 1000)
    return () => window.clearInterval(t)
  }, [])

  // 奖励区简易轮播：每 2.5s 切下一张
  useEffect(() => {
    if (!list.length) return
    const t = window.setInterval(() => {
      setRewardIdx(prev => {
        const next = { ...prev }
        list.forEach((item, i) => {
          const len = item.reward_list?.length ?? 0
          if (len <= 1) return
          next[i] = ((prev[i] ?? 0) + 1) % len
        })
        return next
      })
    }, 2500)
    return () => window.clearInterval(t)
  }, [list])

  const load = useCallback(async (pageNum: number, status: number, reset: boolean) => {
    if (loadingRef.current) return
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    loadingRef.current = true
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        page: String(pageNum),
        page_size: String(PAGE_SIZE),
        status: String(status),
      })
      const res = await fetch(`/api/client/wishExhibition/getList?${qs}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        setLoginOpen(true)
        if (reset) setList([])
        setFinished(true)
        return
      }
      const json = (await res.json()) as ApiResult<WishListRes>
      if (json.code !== 0 || !json.data) {
        if (reset) setList([])
        setFinished(true)
        return
      }
      const rows = (json.data.list ?? []).map(item => ({
        ...item,
        reward_sum_text: calcRewardSumText(item.reward_list || [], item.goods_list || []),
      }))
      setList(prev => (reset ? rows : [...prev, ...rows]))
      setFinished(rows.length < PAGE_SIZE)
      setPage(pageNum)
      if (reset) setRewardIdx({})
    }
    catch {
      if (reset) setList([])
      setFinished(true)
    }
    finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, tab, true)
  }, [tab, load])

  function onScroll(e: UIEvent<HTMLDivElement>) {
    if (finished || loading) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
      void load(page + 1, tab, false)
    }
  }

  const empty = useMemo(() => !loading && list.length === 0, [loading, list.length])
  const tabStyle = TABS[tab]

  return (
    <div className="hx-shell" style={{ backgroundColor: '#fff', backgroundImage: 'none' }}>
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="relative flex h-full items-center justify-center" style={{ paddingLeft: 15, paddingRight: 15 }}>
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              position: 'absolute',
              left: 15,
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: r(4),
              cursor: 'pointer',
              padding: 0,
            }}
          >
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </button>
          <div style={{ fontSize: r(32), fontWeight: 700 }}>心願訂單</div>
        </div>
      </header>

      <div
        style={{
          display: 'flex',
          alignItems: 'stretch',
          flexShrink: 0,
          borderBottom: '1px solid rgba(0,0,0,0.06)',
        }}
      >
        {TABS.map((item, index) => {
          const active = tab === index
          return (
            <button
              key={item.name}
              type="button"
              onClick={() => {
                if (index === tab) return
                setTab(index)
                setList([])
                setFinished(false)
                setPage(1)
              }}
              style={{
                flex: 1,
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: `${r(20)} 0`,
                fontSize: r(24),
                fontWeight: active ? 600 : 400,
                color: active ? '#000' : 'rgba(0,0,0,0.5)',
                position: 'relative',
                cursor: 'pointer',
              }}
            >
              {item.name}
              {active ? (
                <span
                  style={{
                    position: 'absolute',
                    left: '30%',
                    right: '30%',
                    bottom: 0,
                    height: 2,
                    background: '#ffcb10',
                  }}
                />
              ) : null}
            </button>
          )
        })}
      </div>

      <div className="flex-1 overflow-y-auto" style={{ background: '#F8F8F8' }} onScroll={onScroll}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: r(24), padding: r(24) }}>
          {list.map((item, index) => {
            const rewards = item.reward_list || []
            const curReward = rewards[rewardIdx[index] ?? 0] || rewards[0]
            return (
              <div
                key={`${item.master_id}_${item.source_id}_${index}`}
                style={{
                  borderRadius: 8,
                  border: '2px solid #000',
                  padding: r(18),
                  background: `linear-gradient(to bottom, ${tabStyle.classFrom}, ${tabStyle.classTo})`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: r(12) }}>
                  <div
                    style={{
                      borderRadius: 6,
                      background: '#000',
                      padding: `${r(4)} ${r(12)}`,
                      fontSize: r(20),
                      color: '#fff',
                      flexShrink: 0,
                    }}
                  >
                    {SOURCE_MAP[item.source_id] || ''}
                  </div>
                  {tab <= 1 ? (
                    <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                      <StrokeText
                        text={`${tab === 1 ? '獲得' : '預計獲得'} ${item.reward_sum_text || ''}`}
                      />
                    </div>
                  ) : null}
                  <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', fontSize: r(20), flexShrink: 0 }}>
                    {tab === 0 ? (
                      <>
                        剩餘時間：
                        <span style={fontOutfit}>{formatRemain(remainMs)}</span>
                      </>
                    ) : (
                      <span>{tab === 1 ? '已領取' : '已過期'}</span>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    padding: `2px ${r(8)}`,
                    fontSize: r(20),
                  }}
                >
                  <span style={{ fontWeight: 600 }}>當前進度：</span>
                  <span style={{ ...fontOutfit, fontWeight: 600, color: tab !== 1 ? '#FF0606' : undefined }}>
                    {item.light_up_num}
                  </span>
                  <span style={{ ...fontOutfit, fontWeight: 600, padding: '0 2px' }}>/</span>
                  <span style={{ ...fontOutfit, fontWeight: 600 }}>{item.select_goods_total}</span>
                </div>

                <div style={{ position: 'relative', marginTop: 4, display: 'flex', gap: 8, overflow: 'hidden' }}>
                  {rewards.length > 0 && curReward ? (
                    <div style={{ position: 'relative', flexShrink: 0 }}>
                      <RewardCard detail={curReward} />
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          boxSizing: 'border-box',
                          display: 'flex',
                          justifyContent: 'center',
                          borderRadius: 8,
                          paddingTop: '44%',
                          background: tab !== 1 ? 'rgba(0,0,0,0.4)' : undefined,
                        }}
                      >
                        {tab === 1 ? (
                          <div
                            style={{
                              height: r(32),
                              width: r(126),
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: '#E0EE40',
                              fontSize: r(20),
                              fontWeight: 700,
                            }}
                          >
                            已獲得
                          </div>
                        ) : tab === 0 ? (
                          <div style={{ fontSize: r(20), color: '#fff', fontWeight: 700 }}>集齊可得</div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  <div style={{ flex: 1, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                    <div style={{ display: 'flex', gap: r(12) }}>
                      {(item.goods_list || []).map((it, ind) => (
                        <div
                          key={`${ind}_goods`}
                          style={{
                            position: 'relative',
                            boxSizing: 'border-box',
                            flexShrink: 0,
                            overflow: 'hidden',
                            borderRadius: 8,
                            background: '#F8F8F8',
                            padding: 4,
                          }}
                        >
                          <img
                            src={it.cover_pic || ''}
                            alt=""
                            style={{
                              width: r(140),
                              height: r(140),
                              borderRadius: 8,
                              background: '#E6E9EB',
                              objectFit: 'contain',
                            }}
                          />
                          <div style={{ width: r(140), paddingTop: 4, fontSize: r(18) }}>
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.name}</div>
                            <div style={fontOutfit}>
                              {it.recovery_price}
                              {' '}
                              {COIN_UNIT}
                            </div>
                          </div>
                          {it.status === 2 ? (
                            <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}

          {loading ? (
            <div style={{ textAlign: 'center', padding: r(24), color: '#999', fontSize: r(24) }}>載入中...</div>
          ) : null}
          {empty ? (
            <div style={{ textAlign: 'center', padding: r(80), color: '#999', fontSize: r(28) }}>暫無資料</div>
          ) : null}
          {!empty && finished ? (
            <div style={{ textAlign: 'center', padding: r(16), color: '#bbb', fontSize: r(22) }}>沒有更多了</div>
          ) : null}
        </div>
      </div>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void load(1, tab, true)
        }}
      />
    </div>
  )
}
