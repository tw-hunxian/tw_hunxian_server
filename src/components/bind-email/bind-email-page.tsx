'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { fetchUserInfo, getStoredToken, LoginModal } from '@/components/auth/login-modal'

const r = (value: number) => `calc(${value} * var(--rpx))`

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

const EMAIL_RE = /^[\w.%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i

// 对应旧版 pagesA/pages/bindEmail/index.vue
export function BindEmailPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [countdown, setCountdown] = useState(0)
  const [sending, setSending] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const isEmailValid = EMAIL_RE.test(email)

  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    fetchUserInfo(token).then((u) => {
      if (!u) {
        setLoginOpen(true)
        return
      }
      setEmail(u.email || '')
    }).catch(() => setLoginOpen(true))
  }, [])

  useEffect(() => {
    if (countdown <= 0) return
    const timer = setInterval(() => setCountdown(c => Math.max(c - 1, 0)), 1000)
    return () => clearInterval(timer)
  }, [countdown])

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 1500)
  }

  async function handleSendCode() {
    // 旧版文案写死「手機號」，按原逻辑保留
    if (!isEmailValid) {
      showToast('請輸入正確的手機號')
      return
    }
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    setSending(true)
    try {
      const res = await fetch('/api/client/sendEmail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ email, choice: 1 }),
        cache: 'no-store',
      })
      const json = (await res.json()) as ApiResult<unknown>
      if (json.code === 0) {
        showToast('驗證碼已發送')
        setCountdown(60)
      }
      else {
        showToast(json.msg || '發送失敗')
      }
    }
    catch {
      showToast('發送失敗')
    }
    finally {
      setSending(false)
    }
  }

  async function handleSubmit() {
    if (!isEmailValid) {
      showToast('請輸入正確的郵箱')
      return
    }
    if (!code) {
      showToast('請輸入驗證碼')
      return
    }
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    showToast('請稍候')
    try {
      const res = await fetch('/api/client/user/bindEmail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ email, code }),
        cache: 'no-store',
      })
      const json = (await res.json()) as ApiResult<unknown>
      if (json.code === 0) {
        showToast('綁定成功')
        setTimeout(() => router.back(), 800)
      }
      else {
        showToast(json.msg || '綁定失敗')
      }
    }
    catch {
      showToast('綁定失敗')
    }
  }

  return (
    <div className="hx-shell" style={{ backgroundColor: '#ffffff' }}>
      <header style={navbarStyle}>
        <button type="button" onClick={() => router.back()} style={navLeftStyle}>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(4) }}>
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </span>
        </button>
        <div style={navTitleStyle}>綁定郵箱</div>
      </header>

      <div className="hx-scroll" style={{ background: '#f7f6f6' }}>
        <div style={{ padding: r(24) }}>
          <div style={{ borderRadius: 10, overflow: 'hidden', background: '#fff' }}>
            <div style={{ display: 'flex', alignItems: 'center', padding: `${r(20)} ${r(24)}`, borderBottom: '1px solid #ebedf0' }}>
              <span style={{ width: 60, flexShrink: 0, fontSize: r(28) }}>郵箱</span>
              <input
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="請輸入郵箱"
                style={{ flex: 1, border: 'none', outline: 'none', fontSize: r(28), background: 'transparent' }}
              />
              <button
                type="button"
                disabled={!isEmailValid || sending || countdown > 0}
                onClick={handleSendCode}
                style={{
                  height: 24,
                  padding: '0 10px',
                  border: 'none',
                  borderRadius: 4,
                  background: (!isEmailValid || sending || countdown > 0) ? '#eee' : '#FFCB10',
                  fontSize: 12,
                  cursor: (!isEmailValid || sending || countdown > 0) ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {countdown > 0 ? `${countdown}s` : '獲取驗證碼'}
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', padding: `${r(20)} ${r(24)}` }}>
              <span style={{ width: 60, flexShrink: 0, fontSize: r(28), whiteSpace: 'nowrap' }}>驗證碼</span>
              <input
                value={code}
                onChange={e => setCode(e.target.value.slice(0, 50))}
                placeholder="請輸入驗證碼"
                style={{ flex: 1, border: 'none', outline: 'none', fontSize: r(28), background: 'transparent' }}
              />
            </div>
          </div>
        </div>
      </div>

      <div style={{ padding: `${r(24)} ${r(24)} ${r(40)}`, background: '#fff' }}>
        <button
          type="button"
          onClick={handleSubmit}
          style={{
            width: '100%',
            height: 44,
            border: 'none',
            borderRadius: 8,
            background: '#FFCB10',
            fontSize: r(32),
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          確認
        </button>
      </div>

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
        onLoggedIn={(u) => {
          setLoginOpen(false)
          setEmail(u.email || '')
        }}
      />
    </div>
  )
}
