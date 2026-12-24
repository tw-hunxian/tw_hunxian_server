'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

type ExhibitionCategory = {
  exhibition_id: number
  img: string
  lightup_num: number
  name: string
  total: number
}

async function authJson<T>(path: string) {
  const token = getStoredToken()
  const res = await fetch(path, {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) return { ok: false, unauthorized: true as const, data: null as T | null, msg: '請先登入' }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false as const, data: body.code === 0 ? body.data : null, msg: body.msg }
}

export function ExhibitionListPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [list, setList] = useState<ExhibitionCategory[]>([])

  function showToast(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(null), 1800)
  }

  const loadList = useCallback(async () => {
    if (!getStoredToken()) {
      setLoginOpen(true)
      return
    }
    const res = await authJson<ExhibitionCategory[]>('/api/client/exhibition/getExhibitionCategory?is_all=0')
    if (res.unauthorized) {
      setLoginOpen(true)
      return
    }
    if (!res.ok) {
      showToast(res.msg || '加載失敗')
      return
    }
    setList(res.data ?? [])
  }, [])

  useEffect(() => {
    void loadList()
  }, [loadList])

  return (
    <div
      className="hx-shell"
      style={{
        backgroundColor: '#fff',
        backgroundImage: 'url(/static/images/exhibition-bg.png)',
        backgroundSize: '100% auto',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <div
        style={{
          position: 'relative',
          flexShrink: 0,
          zIndex: 10,
          height: 60,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
        }}
      >
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            border: 'none',
            background: 'transparent',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: r(4),
            cursor: 'pointer',
            padding: '0 12px',
          }}
        >
          <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
          <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
        </button>
        <div style={{ fontSize: 16, fontWeight: 600, color: 'rgba(0,0,0,0.9)' }}>展館</div>
      </div>

      <div className="hx-scroll">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            columnGap: r(28),
            rowGap: r(14),
            padding: r(20),
          }}
        >
          {list.map(item => (
            <div
              key={item.exhibition_id}
              role="button"
              tabIndex={0}
              onClick={() => router.push(`/exhibition/detail?exhibition_id=${item.exhibition_id}`)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  router.push(`/exhibition/detail?exhibition_id=${item.exhibition_id}`)
                }
              }}
              style={{
                position: 'relative',
                boxSizing: 'border-box',
                padding: `${r(50)} ${r(20)} ${r(40)}`,
                backgroundImage: 'url(/static/images/exhibition-item-bg.png)',
                backgroundRepeat: 'no-repeat',
                backgroundSize: '100% 100%',
                cursor: 'pointer',
              }}
            >
              <img
                src="/static/images/home-item-ma.png"
                alt=""
                style={{
                  position: 'absolute',
                  left: r(20),
                  top: r(12),
                  width: r(68),
                  height: r(24),
                }}
              />
              <div style={{ position: 'relative', width: '100%', paddingBottom: '100%' }}>
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    boxSizing: 'border-box',
                    overflow: 'hidden',
                    borderRadius: r(12),
                    background: '#000',
                    border: '1px solid #000',
                  }}
                >
                  <img
                    src={item.img || '/static/images/custom-empty.png'}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover', background: '#fff' }}
                  />
                </div>
              </div>
              <div style={{ paddingTop: r(16) }}>
                <div
                  style={{
                    fontSize: r(24),
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    wordBreak: 'break-all',
                  }}
                >
                  {item.name}
                </div>
                <div style={{ fontSize: r(24) }}>
                  當前進度：
                  <span style={{ fontFamily: 'var(--font-outfit)', color: '#FF6C00' }}>{item.lightup_num}</span>
                  {` / ${item.total}`}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void loadList()
        }}
      />
      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}
