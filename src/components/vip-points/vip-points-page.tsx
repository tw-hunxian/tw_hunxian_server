'use client'

import type { CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import {
  type ClientUserInfo,
  fetchUserInfo,
  getStoredToken,
  LoginModal,
} from '@/components/auth/login-modal'
import { PointsRecordModal } from '@/components/vip-points/points-record-modal'
import { TaskDaily } from '@/components/vip-points/task-daily'
import { TaskNew } from '@/components/vip-points/task-new'
import { TaskWeekly } from '@/components/vip-points/task-weekly'

const r = (value: number) => `calc(${value} * var(--rpx))`

type UserWithPoints = ClientUserInfo & { points?: number }

const strokeWhiteOnBlack: CSSProperties = {
  color: '#fff',
  WebkitTextStroke: '1px #000',
  paintOrder: 'stroke fill',
  fontWeight: 600,
}

const strokeBlackOnWhite: CSSProperties = {
  color: '#000',
  WebkitTextStroke: '1px #fff',
  paintOrder: 'stroke fill',
  fontWeight: 600,
}

const pageStyle: CSSProperties = {
  backgroundColor: '#ffe079',
  backgroundImage: 'url(/static/images/vip-points-bg-1.png)', // 覆盖 hx-shell 默认 home-bg
  backgroundSize: '100% auto',
  backgroundRepeat: 'no-repeat',
}

export function VipPointsPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [recordOpen, setRecordOpen] = useState(false)
  const [user, setUser] = useState<UserWithPoints | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  function showToast(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(null), 1500)
  }

  const loadUser = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setUser(null)
      setLoginOpen(true)
      return null
    }
    const info = await fetchUserInfo(token)
    if (!info) {
      setUser(null)
      setLoginOpen(true)
      return null
    }
    setUser(info as UserWithPoints)
    return info as UserWithPoints
  }, [])

  useEffect(() => {
    void loadUser()
  }, [loadUser])

  const points = Number((user as UserWithPoints | null)?.points ?? 0)
  const nickname = user?.nickname || ''
  const avatar = user?.avatar || '/static/images/user-default-avatar.png'

  return (
    <div className="hx-shell" style={pageStyle}>
      <div style={{ position: 'fixed', left: 0, top: 0, zIndex: 2, width: '100%' }}>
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
            onClick={() => router.back()}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              padding: 0,
              cursor: 'pointer',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}>
              <img
                src="/static/images/custom-back.png"
                alt="返回"
                style={{ width: r(60), height: r(60) }}
              />
              <span style={{ fontSize: r(22), ...strokeWhiteOnBlack }}>返回</span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => router.push('/article?id=21')}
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
              <img
                src="/static/images/custom-xy.png"
                alt="規則"
                style={{ width: r(60), height: r(60) }}
              />
              <span style={{ fontSize: r(22), ...strokeWhiteOnBlack }}>規則</span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setRecordOpen(true)}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              padding: 0,
              cursor: 'pointer',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}>
              <img
                src="/static/images/custom-jl.png"
                alt="記錄"
                style={{ width: r(60), height: r(60) }}
              />
              <span style={{ fontSize: r(22), ...strokeWhiteOnBlack }}>記錄</span>
            </div>
          </button>
        </div>
      </div>

      <div className="hx-scroll" style={{ position: 'relative', boxSizing: 'border-box', paddingTop: r(160) }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: r(20), paddingLeft: r(30) }}>
          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <img
              src={avatar}
              alt=""
              style={{
                width: r(152),
                height: r(152),
                borderRadius: '999px',
                border: '2px solid #000',
                background: '#fff',
                objectFit: 'cover',
              }}
            />
          </div>
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              gap: r(16),
              paddingLeft: r(30),
              paddingRight: r(30),
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: r(20) }}>
              <div style={{ fontSize: r(40), ...strokeBlackOnWhite }}>{nickname}</div>
              <img
                src="/static/images/vip-points-crown.png"
                alt=""
                style={{ width: r(48), height: r(38) }}
              />
            </div>
            <div
              style={{
                position: 'relative',
                boxSizing: 'border-box',
                height: r(64),
                width: 'fit-content',
                display: 'flex',
                alignItems: 'center',
                borderRadius: 12,
                background: '#FFE957',
                boxShadow: 'inset 0 2px 0 0 #fff',
                border: '1px solid #000',
              }}
            >
              <img
                src="/static/images/vip-points-jf.png"
                alt=""
                style={{
                  position: 'absolute',
                  width: r(72),
                  height: r(64),
                  left: -1,
                  top: -1,
                }}
              />
              <div
                style={{
                  fontFamily: 'var(--font-outfit)',
                  paddingLeft: r(82),
                  paddingRight: r(16),
                  fontSize: r(28),
                  ...strokeWhiteOnBlack,
                  fontWeight: 500,
                }}
              >
                {points}
              </div>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: r(20),
            paddingTop: r(20),
            paddingBottom: r(20),
          }}
        >
          <TaskNew onRefresh={() => { void loadUser() }} onToast={showToast} />
          <TaskDaily onRefresh={() => { void loadUser() }} onToast={showToast} />
          <TaskWeekly onRefresh={() => { void loadUser() }} onToast={showToast} />
        </div>
      </div>

      <PointsRecordModal open={recordOpen} onClose={() => setRecordOpen(false)} />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void loadUser()
        }}
      />

      {toast ? (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            top: '45%',
            transform: 'translate(-50%, -50%)',
            zIndex: 999,
            maxWidth: '80%',
            padding: `${r(20)} ${r(28)}`,
            borderRadius: r(12),
            background: 'rgba(0,0,0,0.75)',
            color: '#fff',
            fontSize: r(26),
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          {toast}
        </div>
      ) : null}
    </div>
  )
}
