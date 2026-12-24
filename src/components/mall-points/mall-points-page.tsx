'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { LimitedPreviewModal } from '@/components/pay/preview-modal'
import { RechargeModal } from '@/components/pay/recharge-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const NAV_HEIGHT = 60

type MallDetail = {
  points_mall_id?: number
  name: string
  cover_pic: string
  price: number
  stock: number
  vip_level: number
  is_buy: number
  size?: string
  brand?: string
  desc?: string
  detail?: string
  type: number
}

function MallPointsPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const pointsMallId = Number(searchParams.get('points_mall_id') ?? 0)
  const [loginOpen, setLoginOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [rechargeOpen, setRechargeOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [mall, setMall] = useState<MallDetail | null>(null)
  const [buying, setBuying] = useState(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const buyLock = useRef(false)

  function showToast(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }

  const loadDetail = useCallback(async () => {
    if (pointsMallId < 1) return
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    try {
      const res = await fetch(`/api/client/mallPoints/detail?points_mall_id=${pointsMallId}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        setLoginOpen(true)
        return
      }
      const body = (await res.json()) as ApiResult<MallDetail>
      if (body.code !== 0 || !body.data) {
        showToast(body.msg || '載入失敗')
        return
      }
      setMall(body.data)
    }
    catch {
      showToast('系統繁忙,請稍後重試')
    }
  }, [pointsMallId])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  function handleBuy() {
    if (!mall || buyLock.current || buying) return
    if (mall.stock <= 0) {
      showToast('庫存不足')
      return
    }
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    buyLock.current = true
    setBuying(true)
    setPreviewOpen(true)
    window.setTimeout(() => {
      buyLock.current = false
      setBuying(false)
    }, 1000)
  }

  const soldOut = !mall || mall.stock === 0

  return (
    <div
      className="hx-shell relative"
      style={{
        backgroundColor: '#f4f3f3',
        backgroundImage: "url('/static/images/my-bg-new.png')",
        backgroundSize: '100% 100%',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="flex h-full items-center" style={{ paddingLeft: 15, paddingRight: 15 }}>
          <button
            type="button"
            onClick={() => router.back()}
            style={{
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
        </div>
      </header>

      <div className="hx-scroll flex-1 overflow-y-auto" style={{ paddingBottom: 70 }}>
        <div className="flex flex-col" style={{ gap: r(24), padding: r(24), paddingTop: 0 }}>
          <div style={{ borderRadius: r(16), background: '#fff' }}>
            <div className="relative w-full" style={{ paddingBottom: '100%' }}>
              <img
                src={mall?.cover_pic || '/static/images/placeholder.png'}
                alt=""
                className="absolute inset-0 size-full object-contain"
              />
            </div>
          </div>

          <div
            className="flex flex-col"
            style={{ gap: r(20), borderRadius: r(16), background: '#fff', padding: r(24) }}
          >
            <div style={{ fontSize: r(30), color: '#000', fontWeight: 700 }}>{mall?.name || '—'}</div>
            <div className="flex items-center justify-between">
              <div className="flex items-baseline" style={{ gap: r(6), color: '#000', fontWeight: 700 }}>
                <img src="/static/images/monopoly-jl-3.png" alt="" style={{ width: r(32), height: r(32) }} />
                <span
                  style={{
                    fontFamily: 'Outfit, OutfitMedium, sans-serif',
                    fontSize: r(38),
                    fontWeight: 600,
                    lineHeight: 1,
                  }}
                >
                  {mall?.price ?? 0}
                </span>
              </div>
              <div
                style={{
                  fontFamily: 'Outfit, OutfitMedium, sans-serif',
                  height: r(44),
                  borderRadius: 999,
                  background: '#FFEA4B',
                  padding: `0 ${r(14)}`,
                  fontSize: r(24),
                  lineHeight: r(44),
                  border: '1px solid #000',
                }}
              >
                庫存
                {mall?.stock ?? 0}
                個
              </div>
            </div>
          </div>

          <div
            className="overflow-hidden"
            style={{ borderRadius: r(16), background: '#fff', padding: r(24), paddingTop: 0 }}
          >
            <div
              style={{
                fontSize: r(26),
                color: '#000',
                lineHeight: 1,
                padding: r(24),
                paddingLeft: r(16),
                position: 'relative',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  left: 0,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: r(8),
                  height: r(22),
                  background: '#ffea4b',
                  borderRadius: 999,
                }}
              />
              商品詳情
            </div>
            {mall?.detail
              ? (
                  <div
                    className="mall-points-detail"
                    dangerouslySetInnerHTML={{ __html: mall.detail }}
                  />
                )
              : (
                  <div style={{ color: '#999', fontSize: r(24), paddingBottom: r(12) }}>
                    {mall?.desc || '圖片僅供參考，請以實物為準'}
                  </div>
                )}
          </div>
        </div>
      </div>

      <div
        className="absolute bottom-0 left-0 right-0 flex items-center"
        style={{ height: 70, padding: `0 ${r(40)}`, background: 'transparent' }}
      >
        <button
          type="button"
          disabled={soldOut}
          onClick={handleBuy}
          style={{
            height: r(90),
            flex: 1,
            borderRadius: 999,
            background: soldOut ? '#eee' : '#FFEA4B',
            color: '#000',
            fontSize: r(30),
            border: '1px solid #000',
            cursor: soldOut ? 'not-allowed' : 'pointer',
          }}
        >
          {soldOut ? '售罄' : '購買'}
        </button>
      </div>

      <LimitedPreviewModal
        open={previewOpen}
        mode="MALL_POINTS"
        unit="積分"
        params={previewOpen && pointsMallId > 0
          ? { points_mall_id: pointsMallId, num: 1 }
          : null}
        onClose={() => setPreviewOpen(false)}
        onNeedLogin={() => {
          setPreviewOpen(false)
          setLoginOpen(true)
        }}
        onNeedRecharge={() => setRechargeOpen(true)}
        onSuccess={() => {
          showToast('購買成功')
          void loadDetail()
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

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void loadDetail()
        }}
      />
      {toast && <div className="hx-toast">{toast}</div>}

      <style>{`
        .mall-points-detail img {
          display: block !important;
          width: 100% !important;
          height: auto !important;
        }
      `}</style>
    </div>
  )
}

export function MallPointsPage() {
  return (
    <Suspense fallback={<div className="hx-shell" style={{ background: '#f4f3f3' }} />}>
      <MallPointsPageInner />
    </Suspense>
  )
}
