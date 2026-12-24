'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { COIN_UNIT } from '@/lib/home-mock'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PAGE_SIZE = 20
const HASH_RE = /^(0x)?[0-9a-fA-F]+$/

const navbarStyle: CSSProperties = {
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  height: 60,
  flexShrink: 0,
}

const navLeftStyle: CSSProperties = {
  position: 'absolute',
  top: 0,
  bottom: 0,
  left: 0,
  display: 'flex',
  alignItems: 'center',
  padding: '0 12px',
  fontSize: 16,
  color: 'rgba(0, 0, 0, 0.9)',
  background: 'none',
  border: 'none',
  cursor: 'pointer',
}

const navTitleStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  maxWidth: '60%',
  height: '100%',
  margin: '0 auto',
  fontWeight: 600,
  color: 'rgba(0, 0, 0, 0.9)',
}

type UsdtOrderItem = {
  user_recharge_order_id: number
  order_no: string
  price: number
  create_time: string
  is_pay: number
}

// 对应旧版 pagesA/pages/usdt/index.vue
export function UsdtPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [coinUnit, setCoinUnit] = useState(COIN_UNIT)
  const [list, setList] = useState<UsdtOrderItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [promptOpen, setPromptOpen] = useState(false)
  const [promptOrder, setPromptOrder] = useState<UsdtOrderItem | null>(null)
  const [hashInput, setHashInput] = useState('')
  const [hashError, setHashError] = useState('')

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 1500)
  }

  async function loadList(target: number) {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      setLoaded(true)
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/client/user/getUsdtUnpaidJuOrders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ page: target, page_size: PAGE_SIZE }),
        cache: 'no-store',
      })
      if (res.status === 401) {
        setLoginOpen(true)
        return
      }
      const body = (await res.json()) as ApiResult<{ list: UsdtOrderItem[] }>
      if (body.code !== 0) {
        showToast(body.msg || '加載失敗')
        return
      }
      const items = body.data?.list ?? []
      setList(prev => (target === 1 ? items : [...prev, ...items]))
      setHasMore(items.length === PAGE_SIZE)
      setPage(target)
    }
    catch {
      showToast('加載失敗')
    }
    finally {
      setLoading(false)
      setLoaded(true)
    }
  }

  useEffect(() => {
    fetch('/api/client/global/initConfig', { cache: 'no-store' })
      .then(res => res.json() as Promise<ApiResult<{ integral_name?: string }>>)
      .then((body) => {
        if (body.code === 0 && body.data?.integral_name) setCoinUnit(body.data.integral_name)
      })
      .catch(() => {})
    void loadList(1)
  }, [])

  function copyOrderNo(orderNo: string) {
    navigator.clipboard?.writeText(orderNo).then(() => showToast('複製成功')).catch(() => showToast('複製失敗'))
  }

  function handleIssue(item: UsdtOrderItem) {
    if (item.is_pay !== 0) return
    setPromptOrder(item)
    setHashInput('')
    setHashError('')
    setPromptOpen(true)
  }

  async function submitHash() {
    if (!HASH_RE.test(hashInput)) {
      setHashError('請輸入正確的交易hash')
      return
    }
    if (!promptOrder) return
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    showToast('請稍候...')
    try {
      const res = await fetch('/api/client/user/checkUserPayStatus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          order_id: promptOrder.user_recharge_order_id,
          hash: hashInput,
        }),
        cache: 'no-store',
      })
      const body = (await res.json()) as ApiResult<{ is_pay: number, message?: string }>
      if (body.code !== 0) {
        showToast(body.msg || '提交失敗')
        return
      }
      if (body.data?.is_pay) void loadList(1)
      // 旧 PHP 不返回 message，前端兜底文案
      showToast(body.data?.message || '已提交，請等待處理')
      setPromptOpen(false)
    }
    catch {
      showToast('提交失敗')
    }
  }

  return (
    <div className="hx-shell" style={{ backgroundColor: '#fff' }}>
      <header style={navbarStyle}>
        <button type="button" onClick={() => router.back()} style={navLeftStyle}>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(4) }}>
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </span>
        </button>
        <div style={navTitleStyle}>USDT訂單</div>
      </header>

      <div className="hx-scroll" style={{ background: '#F8F8F8', padding: r(24) }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: r(24) }}>
          {list.map((item, index) => (
            <div
              key={`${item.user_recharge_order_id}-${index}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: r(24),
                borderRadius: 12,
                background: '#fff',
                padding: r(24),
                boxShadow: '0 0 2px 0 rgba(0,0,0,0.1)',
              }}
            >
              <div
                style={{ fontSize: r(20), color: '#9e9e9e', cursor: 'pointer' }}
                onClick={() => copyOrderNo(item.order_no)}
              >
                {`訂單號：${item.order_no}`}
                <span style={{ marginLeft: r(10) }}>⧉</span>
              </div>
              <div style={{ boxSizing: 'border-box', border: '6px solid #f4f4f4', borderRadius: 12, padding: r(10) }}>
                <div style={{ display: 'flex', gap: r(16), background: '#fff', padding: r(16) }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: r(20), color: '#9e9e9e' }}>交易額</div>
                    <div style={{ fontSize: r(20), fontFamily: 'var(--font-outfit)' }}>
                      {item.price}
                      <span style={{ fontSize: r(16) }}>{coinUnit}</span>
                    </div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: r(20), color: '#9e9e9e' }}>時間</div>
                    <div style={{ fontSize: r(20), fontFamily: 'var(--font-outfit)' }}>{item.create_time}</div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: r(16), background: '#fff', padding: r(16) }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: r(20), color: '#9e9e9e' }}>狀態</div>
                    <div
                      style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', cursor: item.is_pay === 0 ? 'pointer' : 'default' }}
                      onClick={() => handleIssue(item)}
                    >
                      <span style={{ fontSize: r(20), color: item.is_pay ? '#000' : '#ff0000', fontFamily: 'var(--font-outfit)' }}>
                        {item.is_pay ? '已支付' : '未支付'}
                      </span>
                      {item.is_pay === 0 && (
                        <span style={{ fontSize: r(20), color: '#9e9e9e', marginLeft: r(16) }}>
                          對訂單有疑惑 可點擊處理 ›
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {loaded && !loading && list.length === 0 && (
          <div style={{ textAlign: 'center', color: '#939393', fontSize: 14, marginTop: 60 }}>暫無數據</div>
        )}
        {loading && <div style={{ textAlign: 'center', color: '#939393', fontSize: 14, marginTop: 20 }}>加載中...</div>}
        {!loading && hasMore && (
          <button type="button" onClick={() => loadList(page + 1)} style={{ display: 'block', margin: '12px auto', background: 'none', border: 'none', color: '#939393', cursor: 'pointer' }}>
            加載更多
          </button>
        )}
      </div>

      {promptOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.45)',
          }}
        >
          <div style={{ width: '84%', maxWidth: 340, borderRadius: 12, background: '#fff', padding: r(32), boxSizing: 'border-box' }}>
            <div style={{ fontSize: r(30), fontWeight: 600, textAlign: 'center', marginBottom: r(24) }}>查詢交易狀態</div>
            <input
              value={hashInput}
              onChange={(e) => {
                setHashInput(e.target.value)
                setHashError('')
              }}
              placeholder="請輸入交易hash(可前往錢包查看)"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                height: 40,
                border: '1px solid #ebedf0',
                borderRadius: 8,
                padding: '0 12px',
                fontSize: 13,
                outline: 'none',
              }}
            />
            {hashError && <div style={{ color: '#ff0000', fontSize: 12, marginTop: 6 }}>{hashError}</div>}
            <div style={{ display: 'flex', gap: r(16), marginTop: r(32) }}>
              <button
                type="button"
                onClick={() => setPromptOpen(false)}
                style={{ flex: 1, height: 40, borderRadius: 8, border: '1px solid rgba(0,0,0,0.45)', background: '#fff', cursor: 'pointer' }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={submitHash}
                style={{ flex: 1, height: 40, borderRadius: 8, border: 'none', background: '#FFCB10', cursor: 'pointer' }}
              >
                提交
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div style={{
          position: 'fixed',
          left: '50%',
          bottom: 80,
          transform: 'translateX(-50%)',
          zIndex: 1100,
          padding: '8px 16px',
          borderRadius: 8,
          background: 'rgba(0,0,0,0.75)',
          color: '#fff',
          fontSize: 13,
        }}
        >
          {toast}
        </div>
      )}

      <LoginModal
        open={loginOpen}
        onClose={() => {
          setLoginOpen(false)
          if (!getStoredToken()) router.back()
        }}
        onLoggedIn={() => {
          setLoginOpen(false)
          void loadList(1)
        }}
      />
    </div>
  )
}
