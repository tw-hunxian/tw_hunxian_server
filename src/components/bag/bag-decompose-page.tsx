'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import {
  type BagGoodsPayload,
  clearBagGoodsData,
  readBagGoodsData,
} from '@/components/bag/bag-goods-storage'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PLATFORM_COIN = '水晶'

export function BagDecomposePage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [goods, setGoods] = useState<BagGoodsPayload[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const lockRef = useRef(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function showToast(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }

  useEffect(() => {
    const list = readBagGoodsData()
    if (list.length === 0) {
      showToast('請選擇賞品')
      router.replace('/bag')
      return
    }
    setGoods(list)
  }, [router])

  const totalPrice = useMemo(
    () => goods.reduce((sum, item) => sum + Number(item.recovery_price || 0) * Number(item.change_num || 0), 0),
    [goods],
  )

  async function handleDecompose() {
    if (lockRef.current || submitting) return
    if (goods.length === 0) {
      showToast('請選擇賞品')
      return
    }
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    lockRef.current = true
    setSubmitting(true)
    try {
      const goods_data = JSON.stringify(goods.map(item => ({
        goods_id: item.goods_id,
        num: item.change_num,
      })))
      const res = await fetch('/api/client/prizeBag/cloudSend', {
        method: 'POST',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prize_type: 1, coin_type: 1, goods_data }),
      })
      if (res.status === 401) {
        setLoginOpen(true)
        return
      }
      const body = (await res.json()) as ApiResult<null>
      if (body.code !== 0) {
        showToast(body.msg || '分解失敗')
        return
      }
      clearBagGoodsData()
      showToast('分解成功')
      window.setTimeout(() => router.replace('/bag'), 800)
    }
    catch {
      showToast('系統繁忙,請稍後重試')
    }
    finally {
      lockRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <div className="hx-shell" style={{ background: '#F8F8F8' }}>
      <header
        className="relative shrink-0 bg-white"
        style={{
          boxSizing: 'content-box',
          height: 44,
          paddingTop: 'env(safe-area-inset-top)',
          borderBottom: '1px solid #f0f0f0',
        }}
      >
        <div className="relative flex h-full items-center justify-center">
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              padding: 8,
              cursor: 'pointer',
            }}
          >
            <img src="/static/images/roll-back.png" alt="" style={{ width: 24, height: 24 }} />
          </button>
          <div style={{ fontSize: 16, fontWeight: 700 }}>分解</div>
        </div>
      </header>

      <div className="flex flex-1 flex-col overflow-hidden" style={{ gap: r(24), padding: r(24) }}>
        <div className="flex-1 overflow-y-auto rounded-[10px] bg-white" style={{ padding: r(10) }}>
          <div className="flex flex-col" style={{ gap: r(16) }}>
            {goods.map(item => (
              <div key={item.goods_id} className="flex items-center" style={{ gap: r(16), padding: r(12) }}>
                <img
                  src={item.cover_pic || '/static/images/wish.png'}
                  alt=""
                  style={{ width: r(120), height: r(120), borderRadius: 8, objectFit: 'cover', background: '#f5f5f5' }}
                />
                <div className="min-w-0 flex-1">
                  <div style={{ fontSize: r(26), fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.name}
                  </div>
                  <div className="mt-2 flex items-center justify-between" style={{ fontSize: r(24), color: '#666' }}>
                    <span>
                      {item.recovery_price}
                      {' '}
                      {PLATFORM_COIN}
                    </span>
                    <span>
                      ×
                      {item.change_num}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-[10px] bg-white" style={{ padding: r(24) }}>
          <span style={{ fontSize: r(26), fontWeight: 600 }}>總價值</span>
          <span style={{ fontFamily: 'Outfit, sans-serif', fontSize: r(30), color: '#FF9F07', fontWeight: 600 }}>
            {totalPrice}
            <span style={{ fontSize: r(20) }}>{PLATFORM_COIN}</span>
          </span>
        </div>

        <div className="rounded-[10px] bg-white" style={{ padding: r(24) }}>
          <div style={{ fontSize: r(26), fontWeight: 600, color: '#000' }}>分解后獲得</div>
          {/* 对齐旧版 cloudSend：grid-cols-2 + 选中 b-#FFCB10 / bg-#FFCB10/20 */}
          <div
            className="grid grid-cols-2"
            style={{ marginTop: r(20), gap: 10 }}
          >
            <div
              className="flex items-center justify-center"
              style={{
                gap: 6,
                border: '1px solid #FFCB10',
                background: 'rgba(255, 203, 16, 0.2)',
                borderRadius: 12,
                padding: 10,
              }}
            >
              <img
                src="/static/images/custom-gold-icon.png"
                alt=""
                style={{ width: 20, height: 20, objectFit: 'contain' }}
              />
              <span style={{ fontSize: 14, color: '#000', lineHeight: 1 }}>{PLATFORM_COIN}</span>
            </div>
          </div>
        </div>

        <div className="rounded-[10px] bg-white" style={{ padding: r(24) }}>
          <div style={{ fontSize: r(26), fontWeight: 600, color: '#191919', marginBottom: r(20) }}>分解須知</div>
          <div style={{ fontSize: r(20), color: '#7d7d7d', lineHeight: 1.6 }}>
            抽賞品的待發貨賞品在賞袋中展示，也可以選擇將不喜歡的賞品發起分解。分解獲得的
            {PLATFORM_COIN}
            可用于平台商城兌換，一旦分解不可撤銷。詳見
            <Link href="/article?id=3" style={{ fontWeight: 600, color: '#191919' }}>《購買說明》</Link>
            <Link href="/article?id=4" style={{ fontWeight: 600, color: '#191919' }}>《發貨須知》</Link>
          </div>
        </div>
      </div>

      <div className="bg-white" style={{ padding: `${r(24)} ${r(24)} calc(${r(40)} + env(safe-area-inset-bottom))` }}>
        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleDecompose()}
          style={{
            width: '100%',
            height: 44,
            border: 'none',
            borderRadius: 999,
            background: '#F8CB10',
            fontSize: 16,
            fontWeight: 700,
            opacity: submitting ? 0.6 : 1,
            cursor: submitting ? 'not-allowed' : 'pointer',
          }}
        >
          分解
        </button>
      </div>

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} onLoggedIn={() => setLoginOpen(false)} />
      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}
