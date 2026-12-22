'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PAGE_SIZE = 20

interface CreateRecordItem {
  roll_id: number
  title: string
  start_time: string
  end_time: string
  attr_type: number
  attr_value: string
  is_release: number
  is_reject: number
  create_time: string
}

const pageStyle: CSSProperties = { backgroundColor: '#F9F9EF' }
const navbarStyle: CSSProperties = {
  position: 'relative',
  boxSizing: 'content-box',
  display: 'flex',
  alignItems: 'center',
  height: 44,
  flexShrink: 0,
  paddingTop: 'env(safe-area-inset-top)',
}

async function authFetch<T>(path: string): Promise<{ ok: boolean, unauthorized: boolean, data: T | null }> {
  const token = getStoredToken()
  const res = await fetch(path, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } })
  if (res.status === 401) return { ok: false, unauthorized: true, data: null }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false, data: body.code === 0 ? body.data : null }
}

// 創建記錄：对应旧版 record-create.vue
export default function Page() {
  const router = useRouter()
  const [list, setList] = useState<CreateRecordItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [needLogin, setNeedLogin] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)

  async function loadPage(target: number, replace: boolean) {
    setLoading(true)
    const res = await authFetch<{ list: CreateRecordItem[] }>(
      `/api/client/roll/createRecord?page=${target}&page_size=${PAGE_SIZE}`,
    ).catch(() => ({ ok: false, unauthorized: false, data: null }))
    setLoading(false)
    setLoaded(true)
    if (res.unauthorized) {
      setNeedLogin(true)
      setLoginOpen(true)
      return
    }
    const items = res.data?.list ?? []
    setList(prev => (replace ? items : [...prev, ...items]))
    setHasMore(items.length === PAGE_SIZE)
    setPage(target)
  }

  useEffect(() => {
    if (!getStoredToken()) {
      setNeedLogin(true)
      setLoginOpen(true)
      setLoaded(true)
      return
    }
    void loadPage(1, true)
  }, [])

  return (
    <div className="hx-shell flex flex-col" style={pageStyle}>
      <header style={navbarStyle}>
        <button type="button" className="absolute left-[15px]" onClick={() => router.back()}>
          <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
        </button>
        <div className="mx-auto" style={{ fontSize: 17, fontWeight: 600 }}>創建記錄</div>
      </header>

      <div
        className="min-h-0 flex-1 overflow-y-auto"
        style={{ padding: r(24) }}
        onScroll={(e) => {
          const el = e.currentTarget
          if (!hasMore || loading || needLogin) return
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) void loadPage(page + 1, false)
        }}
      >
        <div className="flex flex-col" style={{ gap: r(20) }}>
          {list.map(item => (
            <button
              key={item.roll_id}
              type="button"
              className="rounded-xl bg-white text-left"
              style={{ padding: r(20) }}
              onClick={() => router.push(`/roll?roll_id=${item.roll_id}`)}
            >
              <div
                className="mb-3 flex items-center justify-between"
                style={{ paddingBottom: r(20), borderBottom: '1px solid #E5E5E5', marginBottom: r(20) }}
              >
                <span
                  className="rounded px-2 py-0.5 text-white"
                  style={{
                    fontSize: r(22),
                    background: item.attr_type === 1 ? '#fa4350' : '#34d19d',
                  }}
                >
                  {item.attr_type === 1 ? '密碼房' : '流水房'}
                </span>
                <span
                  className="ml-3 mr-auto"
                  style={{ fontSize: r(24), color: '#999', lineHeight: 1, fontFamily: 'Outfit, sans-serif' }}
                >
                  {item.create_time}
                </span>
                {item.is_reject === 1 && (
                  <span style={{ fontSize: r(22), color: '#fa4350', border: '1px solid #fa4350', borderRadius: 4, padding: '2px 6px' }}>
                    被駁回
                  </span>
                )}
                {item.is_reject !== 1 && item.is_release === 0 && (
                  <span style={{ fontSize: r(22), color: '#f0883a', border: '1px solid #f0883a', borderRadius: 4, padding: '2px 6px' }}>
                    審核中
                  </span>
                )}
                {item.is_reject !== 1 && item.is_release === 1 && (
                  <span style={{ fontSize: r(22), color: '#34d19d', border: '1px solid #34d19d', borderRadius: 4, padding: '2px 6px' }}>
                    審核通過
                  </span>
                )}
              </div>
              <div className="flex flex-col" style={{ gap: r(10) }}>
                <div style={{ fontSize: r(28), color: '#333', fontWeight: 700 }}>{item.title}</div>
                {item.attr_type === 1 && (
                  <div style={{ fontSize: r(24), color: '#7d7d7d' }}>口令：{item.attr_value}</div>
                )}
                {item.attr_type === 2 && (
                  <div style={{ fontSize: r(24), color: '#7d7d7d' }}>金額：{item.attr_value}</div>
                )}
                <div style={{ fontSize: r(24), color: '#7d7d7d', fontFamily: 'Outfit, sans-serif' }}>
                  {item.start_time}
                  {' '}
                  ~
                  {' '}
                  {item.end_time}
                </div>
              </div>
            </button>
          ))}
        </div>
        {loading && <div className="py-4 text-center" style={{ fontSize: r(24) }}>載入中...</div>}
        {loaded && !loading && list.length === 0 && !needLogin && (
          <div className="py-8 text-center" style={{ fontSize: r(26) }}>暫無數據</div>
        )}
      </div>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          setNeedLogin(false)
          void loadPage(1, true)
        }}
      />
    </div>
  )
}
