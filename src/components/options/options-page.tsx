'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import type { ClientUserInfo } from '@/components/auth/login-modal'
import { clearStoredToken, fetchUserInfo, getStoredToken } from '@/components/auth/login-modal'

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
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

type MenuItem = {
  title: string
  href?: string
  onClick?: () => void
}

// 对应旧版 pagesA/pages/options/index.vue
export function OptionsPage() {
  const router = useRouter()
  const [user, setUser] = useState<ClientUserInfo | null>(null)
  const [usdtChannel, setUsdtChannel] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    const token = getStoredToken()
    if (token) {
      fetchUserInfo(token).then(setUser).catch(() => setUser(null))
    }
    // 对齐 configStore.payChannel.includes('usdt')
    fetch('/api/client/global/initConfig', { cache: 'no-store' })
      .then(res => res.json() as Promise<ApiResult<{ app_pay_channel?: string | string[] }>>)
      .then((body) => {
        const raw = body.data?.app_pay_channel
        const channels = Array.isArray(raw)
          ? raw.map(String)
          : String(raw || '').split(',').map(s => s.trim()).filter(Boolean)
        setUsdtChannel(channels.includes('usdt'))
      })
      .catch(() => setUsdtChannel(false))
  }, [])

  // 主播/营销人员才显示粉絲情況
  const isAnchor = user?.user_identity === 1 || user?.user_identity === 2

  const items = useMemo(() => {
    const list: MenuItem[] = [
      { title: '隱私政策', href: '/article?id=2' },
      { title: '用戶協議', href: '/article?id=1' },
    ]
    if (user) {
      list.push(
        { title: '個人資料', href: '/user' },
        { title: '地址管理', href: '/address' },
        { title: '綁定郵箱', href: '/bind-email' },
      )
      if (isAnchor) list.push({ title: '粉絲情況', href: '/fans' })
      if (usdtChannel) list.push({ title: 'USDT訂單', href: '/usdt' })
      list.push({ title: '退出登錄', onClick: () => setConfirmOpen(true) })
    }
    return list
  }, [user, isAnchor, usdtChannel])

  // 对齐旧版 clearUserInfo：只清本地，不调 loginOut
  function handleLogout() {
    clearStoredToken()
    setConfirmOpen(false)
    router.replace('/')
  }

  return (
    <div className="hx-shell" style={{ backgroundColor: '#F8F8F8' }}>
      <header style={navbarStyle}>
        <button type="button" onClick={() => router.back()} style={navLeftStyle}>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(4) }}>
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </span>
        </button>
        <div style={navTitleStyle}>通用設置</div>
      </header>

      <div className="hx-scroll">
        <div style={{ background: '#fff' }}>
          {items.map((item, index) => (
            <button
              key={item.title}
              type="button"
              onClick={() => {
                if (item.onClick) item.onClick()
                else if (item.href) router.push(item.href)
              }}
              style={{
                display: 'flex',
                width: '100%',
                alignItems: 'center',
                justifyContent: 'space-between',
                boxSizing: 'border-box',
                padding: `${r(28)} ${r(32)}`,
                border: 'none',
                borderBottom: index < items.length - 1 ? '1px solid #ebedf0' : 'none',
                background: '#fff',
                cursor: 'pointer',
                fontSize: r(28),
                color: '#323233',
                textAlign: 'left',
              }}
            >
              <span>{item.title}</span>
              <span style={{ color: '#969799', fontSize: r(28) }}>›</span>
            </button>
          ))}
        </div>
      </div>

      {confirmOpen && (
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
          onClick={() => setConfirmOpen(false)}
        >
          <div
            style={{
              width: '80%',
              maxWidth: 320,
              borderRadius: 12,
              background: '#fff',
              padding: r(40),
              boxSizing: 'border-box',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ fontSize: r(30), textAlign: 'center', marginBottom: r(40) }}>
              確定退出登錄嗎？
            </div>
            <div style={{ display: 'flex', gap: r(20) }}>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                style={{
                  flex: 1,
                  height: 40,
                  borderRadius: 8,
                  border: '1px solid rgba(0,0,0,0.45)',
                  background: '#fff',
                  cursor: 'pointer',
                }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleLogout}
                style={{
                  flex: 1,
                  height: 40,
                  borderRadius: 8,
                  border: 'none',
                  background: '#FFCB10',
                  cursor: 'pointer',
                }}
              >
                確定
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
