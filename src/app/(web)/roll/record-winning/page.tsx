'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PAGE_SIZE = 20

interface WinningPrize {
  roll_prize_id: number
  name: string
  cover_pic: string
  attr_type: number
  num?: number
}

interface RecordItem {
  nickname: string
  avatar: string
  code: string
  winning_time: string
  winning_prize_list: WinningPrize[]
  newWinning?: WinningPrize[]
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

async function authFetch<T>(path: string): Promise<{ ok: boolean, unauthorized: boolean, data: T | null, msg: string }> {
  const token = getStoredToken()
  const res = await fetch(path, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } })
  if (res.status === 401) return { ok: false, unauthorized: true, data: null, msg: '' }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false, data: body.code === 0 ? body.data : null, msg: body.msg }
}

function aggregateWinning(list: WinningPrize[]): WinningPrize[] {
  const result: WinningPrize[] = []
  for (const it of list) {
    const existing = result.find(i => i.roll_prize_id === it.roll_prize_id)
    if (existing) {
      existing.num = (existing.num || 0) + 1
    }
    else {
      result.push({
        ...it,
        cover_pic: it.attr_type === 1 ? it.cover_pic : '/static/images/roll-couponicon.png',
        num: 1,
      })
    }
  }
  return result
}

// 对齐旧 custom-loadmore / wd-loadmore finished：左右短线 +「已全部加載」
function LoadMoreFinished() {
  return (
    <div
      className="flex items-center justify-center"
      style={{ padding: '20px 0', gap: r(16) }}
    >
      <div style={{ flex: 1, maxWidth: '26%', height: 1, background: '#e5e5e5' }} />
      <span style={{ fontSize: 12, color: '#999', whiteSpace: 'nowrap' }}>已全部加載</span>
      <div style={{ flex: 1, maxWidth: '26%', height: 1, background: '#e5e5e5' }} />
    </div>
  )
}

// 全局中獎記錄：对应旧版 record-winning.vue（不传 roll_id）
export default function Page() {
  const router = useRouter()
  const [list, setList] = useState<RecordItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [needLogin, setNeedLogin] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)

  async function loadPage(target: number, replace: boolean) {
    setLoading(true)
    const res = await authFetch<{ list: RecordItem[] }>(
      `/api/client/roll/winningRecord?page=${target}&page_size=${PAGE_SIZE}`,
    ).catch(() => ({ ok: false, unauthorized: false, data: null, msg: '' }))
    setLoading(false)
    setLoaded(true)
    if (res.unauthorized) {
      setNeedLogin(true)
      setLoginOpen(true)
      return
    }
    const items = (res.data?.list ?? []).map(item => ({
      ...item,
      newWinning: aggregateWinning(item.winning_prize_list ?? []),
    }))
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

  const finished = loaded && !loading && !hasMore && list.length > 0

  return (
    <div className="hx-shell flex flex-col" style={pageStyle}>
      {/* 对齐旧 com-navbar 默认：common-back + 居中标题 */}
      <header style={navbarStyle}>
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            padding: '0 16px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <img src="/static/images/common-back.png" alt="" style={{ width: 24, height: 24 }} />
        </button>
        <div style={{ margin: '0 auto', fontSize: 17, fontWeight: 600 }}>中獎記錄</div>
      </header>

      <div
        className="min-h-0 flex-1 overflow-y-auto"
        style={{ padding: `${0} ${r(24)} ${r(24)}` }}
        onScroll={(e) => {
          const el = e.currentTarget
          if (!hasMore || loading || needLogin) return
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) void loadPage(page + 1, false)
        }}
      >
        <div className="flex flex-col" style={{ gap: r(20) }}>
          {list.map(item => (
            <div
              key={item.code}
              style={{
                borderRadius: r(12),
                background: '#fff',
                boxShadow: '1px 1px 10px 0 rgba(86,86,86,0.1)',
              }}
            >
              <div
                className="flex items-center"
                style={{ padding: r(16), borderBottom: '1px solid #e9e9e9' }}
              >
                <img
                  src={item.avatar}
                  alt=""
                  className="rounded-full object-cover"
                  style={{ width: r(60), height: r(60) }}
                />
                <span
                  className="line-clamp-1"
                  style={{
                    fontSize: r(20),
                    color: '#030303',
                    lineHeight: 1,
                    paddingLeft: r(6),
                    paddingRight: r(6),
                  }}
                >
                  {item.nickname}
                </span>
                <span
                  className="ml-auto"
                  style={{
                    fontSize: r(40),
                    color: '#ff9a17',
                    fontWeight: 600,
                    fontFamily: 'Outfit, sans-serif',
                  }}
                >
                  {item.code}
                </span>
              </div>
              <div className="flex flex-col" style={{ gap: r(16), padding: r(20) }}>
                {(item.newWinning ?? []).map(it => (
                  <div key={it.roll_prize_id} className="flex items-center">
                    <img
                      src={it.cover_pic}
                      alt=""
                      className="object-cover"
                      style={{ width: r(100), height: r(100), borderRadius: r(8) }}
                    />
                    <span
                      className="line-clamp-1 flex-1"
                      style={{
                        fontSize: r(24),
                        color: '#5a5a5a',
                        lineHeight: 1,
                        paddingLeft: r(16),
                        paddingRight: r(16),
                      }}
                    >
                      {it.name}
                    </span>
                    <span
                      className="ml-auto flex items-end"
                      style={{
                        fontSize: r(24),
                        color: '#5a5a5a',
                        fontFamily: 'Outfit, sans-serif',
                      }}
                    >
                      <span style={{ fontSize: r(20) }}>×</span>
                      {it.num}
                    </span>
                  </div>
                ))}
              </div>
              <div
                className="flex"
                style={{ padding: r(20), borderTop: '1px solid #e9e9e9' }}
              >
                <span
                  className="ml-auto"
                  style={{
                    fontSize: r(20),
                    color: '#8f8f8f',
                    fontFamily: 'Outfit, sans-serif',
                  }}
                >
                  {item.winning_time}
                </span>
              </div>
            </div>
          ))}
        </div>

        {loading && (
          <div style={{ textAlign: 'center', color: '#999', fontSize: 12, padding: '20px 0' }}>
            載入中...
          </div>
        )}
        {loaded && !loading && list.length === 0 && !needLogin && (
          <div className="py-8 text-center" style={{ fontSize: r(26), color: '#8d8d8d' }}>
            暫無數據
          </div>
        )}
        {finished && <LoadMoreFinished />}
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
