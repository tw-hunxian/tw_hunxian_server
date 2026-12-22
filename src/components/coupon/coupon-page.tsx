'use client'

import type { UIEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { CardCoupon, type CouponCardData } from '@/components/coupon/card-coupon'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const NAV_HEIGHT = 60
const PAGE_SIZE = 20

const TABS = [
  { value: 0, label: '待使用' },
  { value: 1, label: '已使用' },
  { value: 2, label: '已過期' },
] as const

function CouponPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [loginOpen, setLoginOpen] = useState(false)
  const [tab, setTab] = useState(0)
  const [list, setList] = useState<CouponCardData[]>([])
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [page, setPage] = useState(1)
  const [alertMsg, setAlertMsg] = useState<string | null>(null)
  const loadingRef = useRef(false)
  const adClaimedRef = useRef(false)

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
      const res = await fetch(`/api/client/user/userCoupons?${qs}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        setLoginOpen(true)
        if (reset) setList([])
        setFinished(true)
        return
      }
      const json = (await res.json()) as ApiResult<{ total: number, list: CouponCardData[] }>
      if (json.code !== 0 || !json.data) {
        if (reset) setList([])
        setFinished(true)
        return
      }
      const rows = json.data.list ?? []
      setList(prev => (reset ? rows : [...prev, ...rows]))
      setFinished(rows.length < PAGE_SIZE)
      setPage(pageNum)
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

  const claimAdCoupon = useCallback(async (adId: number) => {
    const token = getStoredToken()
    if (!token || adId < 1) return
    try {
      const res = await fetch('/api/client/user/adCouponReceive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ad_id: adId }),
        cache: 'no-store',
      })
      const json = (await res.json()) as ApiResult<null>
      if (json.code === 0) {
        setAlertMsg('您已成功領取優惠券')
      }
    }
    catch {
      // 与旧版一致：失败静默
    }
  }, [])

  useEffect(() => {
    void load(1, tab, true)
  }, [tab, load])

  useEffect(() => {
    if (adClaimedRef.current) return
    const adId = Number(searchParams.get('ad_id') ?? 0)
    if (!Number.isInteger(adId) || adId < 1) return
    if (!getStoredToken()) {
      setLoginOpen(true)
      return
    }
    adClaimedRef.current = true
    void claimAdCoupon(adId)
  }, [searchParams, claimAdCoupon])

  function onScroll(e: UIEvent<HTMLDivElement>) {
    if (finished || loading) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
      void load(page + 1, tab, false)
    }
  }

  function handleTabClick(value: number) {
    if (value === tab) return
    setTab(value)
    setList([])
    setFinished(false)
    setPage(1)
  }

  function handleCardClick(item: CouponCardData) {
    if (item.status === 0) router.push('/')
  }

  return (
    <div
      className="hx-shell"
      style={{ backgroundColor: '#fff', backgroundImage: 'none' }} // 覆盖默认 home-bg，对齐旧版 bg-#fff
    >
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
          <div style={{ fontSize: r(32), fontWeight: 700 }}>優惠券</div>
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
        {TABS.map(item => {
          const active = tab === item.value
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => handleTabClick(item.value)}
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
              {item.label}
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

      <div className="hx-scroll" onScroll={onScroll}>
        <div style={{ padding: `${r(10)} ${r(24)} ${r(24)}` }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: r(24),
            }}
          >
            {list.map((item, index) => (
              <CardCoupon
                key={`${item.status}-${item.expire_time}-${item.attr_value}-${index}`}
                data={item}
                onClick={() => handleCardClick(item)}
              />
            ))}
          </div>
          {loading ? (
            <div style={{ textAlign: 'center', color: '#999', fontSize: r(22), padding: r(24) }}>載入中…</div>
          ) : null}
          {!loading && list.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#999', fontSize: r(22), padding: r(80) }}>暫無數據</div>
          ) : null}
          {!loading && finished && list.length > 0 ? (
            <div style={{ textAlign: 'center', color: '#999', fontSize: r(20), padding: r(16) }}>沒有更多了</div>
          ) : null}
        </div>
      </div>

      {alertMsg ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 980,
            background: 'rgba(0,0,0,0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          role="presentation"
        >
          <div
            style={{
              width: r(560),
              borderRadius: r(20),
              background: '#fff',
              padding: r(40),
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: r(32), fontWeight: 700, marginBottom: r(20) }}>提示</div>
            <div style={{ fontSize: r(26), color: '#333', marginBottom: r(36) }}>{alertMsg}</div>
            <button
              type="button"
              onClick={() => {
                setAlertMsg(null)
                void load(1, tab, true)
              }}
              style={{
                appearance: 'none',
                border: 'none',
                borderRadius: r(40),
                background: '#ffcb10',
                color: '#000',
                fontWeight: 600,
                fontSize: r(28),
                padding: `${r(16)} ${r(60)}`,
                cursor: 'pointer',
              }}
            >
              確定
            </button>
          </div>
        </div>
      ) : null}

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          const adId = Number(searchParams.get('ad_id') ?? 0)
          if (!adClaimedRef.current && Number.isInteger(adId) && adId > 0) {
            adClaimedRef.current = true
            void claimAdCoupon(adId)
          }
          void load(1, tab, true)
        }}
      />

    </div>
  )
}

export function CouponPage() {
  return (
    <Suspense fallback={<div className="hx-shell" style={{ backgroundColor: '#fff', backgroundImage: 'none' }} />}>
      <CouponPageInner />
    </Suspense>
  )
}
