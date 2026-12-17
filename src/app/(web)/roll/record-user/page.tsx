'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { use, useEffect, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PAGE_SIZE = 50

interface WinningPrize {
  roll_prize_id: number
  name: string
  cover_pic: string
  attr_type: number
  num?: number
}

interface RecordItem {
  uid?: number
  nickname: string
  avatar: string
  code: string
  code_num?: number
  winning_time?: string
  winning_prize_list?: WinningPrize[]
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

// 參與記錄：对应旧版 record-user.vue
export default function Page({ searchParams }: { searchParams: Promise<{ roll_id?: string }> }) {
  const router = useRouter()
  const { roll_id: rollIdParam } = use(searchParams)
  const rollId = Number(rollIdParam ?? 0)
  const [tab, setTab] = useState(0)
  const [list, setList] = useState<RecordItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [needLogin, setNeedLogin] = useState(false)
  const [loaded, setLoaded] = useState(false)

  async function loadPage(target: number, action: number, replace: boolean) {
    if (!rollId) return
    setLoading(true)
    const path = action === 0
      ? `/api/client/roll/allJoinRecord?page=${target}&page_size=${PAGE_SIZE}&roll_id=${rollId}`
      : `/api/client/roll/winningRecord?page=${target}&page_size=${PAGE_SIZE}&roll_id=${rollId}`
    const res = await authFetch<{ list: RecordItem[] }>(path)
      .catch(() => ({ ok: false, unauthorized: false, data: null, msg: '' }))
    setLoading(false)
    setLoaded(true)
    if (res.unauthorized) {
      setNeedLogin(true)
      return
    }
    const items = (res.data?.list ?? []).map(item => ({
      ...item,
      newWinning: action === 1 ? aggregateWinning(item.winning_prize_list ?? []) : undefined,
    }))
    setList(prev => (replace ? items : [...prev, ...items]))
    setHasMore(items.length === PAGE_SIZE)
    setPage(target)
  }

  useEffect(() => {
    if (!getStoredToken()) {
      setNeedLogin(true)
      setLoaded(true)
      return
    }
    setList([])
    void loadPage(1, tab, true)
  }, [rollId, tab])

  return (
    <div className="hx-shell" style={pageStyle}>
      <header style={navbarStyle}>
        <button
          type="button"
          onClick={() => router.back()}
          style={{ position: 'absolute', left: 0, top: 0, bottom: 0, padding: '0 16px', border: 'none', background: 'none', cursor: 'pointer' }}
        >
          <img src="/static/images/common-back.png" alt="" style={{ width: 24, height: 24 }} />
        </button>
        <div style={{ margin: '0 auto', fontWeight: 600 }}>參與記錄</div>
      </header>

      <div style={{ display: 'flex', justifyContent: 'center', padding: `0 ${r(24)} ${r(24)}` }}>
        <div
          style={{
            width: '50vw',
            maxWidth: 240,
            display: 'flex',
            overflow: 'hidden',
            borderRadius: 999,
            background: '#fff',
            padding: 2,
          }}
        >
          {['全部記錄', '中獎用戶'].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setTab(idx)}
              style={{
                flex: 1,
                border: 'none',
                borderRadius: 999,
                padding: `${r(12)} 0`,
                fontSize: r(26),
                background: tab === idx ? '#ffe809' : 'transparent',
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="hx-scroll" style={{ padding: `0 ${r(24)} ${r(24)}` }}>
        {needLogin && <div style={{ textAlign: 'center', color: '#8d8d8d', fontSize: r(24) }}>請先登入</div>}
        {loaded && !needLogin && list.length === 0 && !loading && (
          <div style={{ textAlign: 'center', color: '#8d8d8d', fontSize: r(24), paddingTop: r(40) }}>暫無資料</div>
        )}

        <div
          style={{
            display: 'grid',
            gap: r(16),
            gridTemplateColumns: tab === 0 ? 'repeat(5, minmax(0, 1fr))' : '1fr',
          }}
        >
          {list.map((item, index) => (
            <div
              key={`${item.uid ?? item.code}-${index}`}
              style={{
                borderRadius: r(12),
                background: '#fff',
                boxShadow: '1px 1px 10px 0 rgba(86,86,86,0.1)',
              }}
            >
              {tab === 0 ? (
                <>
                  <div style={{ position: 'relative', width: '100%', paddingTop: '100%', overflow: 'hidden', borderRadius: r(12) }}>
                    <img
                      src={item.avatar}
                      alt=""
                      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        right: 0,
                        bottom: 0,
                        borderTopLeftRadius: r(8),
                        background: 'rgba(0,0,0,0.5)',
                        padding: `0 ${r(16)}`,
                        fontSize: r(16),
                        fontWeight: 600,
                        color: '#ff9a17',
                      }}
                    >
                      {item.code_num ?? 0}
                    </div>
                  </div>
                  <div
                    style={{
                      padding: `${r(8)} 0`,
                      lineHeight: 1,
                      textAlign: 'center',
                      fontSize: r(16),
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.nickname}
                  </div>
                </>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', padding: r(16), borderBottom: '1px solid #e9e9e9' }}>
                    <img src={item.avatar} alt="" style={{ width: r(60), height: r(60), borderRadius: '50%', objectFit: 'cover' }} />
                    <div style={{ padding: `0 ${r(6)}`, fontSize: r(20), color: '#030303', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.nickname}
                    </div>
                    <div style={{ marginLeft: 'auto', fontSize: r(40), fontWeight: 600, color: '#ff9a17' }}>{item.code}</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: r(16), padding: r(20) }}>
                    {(item.newWinning ?? []).map(it => (
                      <div key={it.roll_prize_id} style={{ display: 'flex', alignItems: 'center' }}>
                        <img src={it.cover_pic} alt="" style={{ width: r(100), height: r(100), borderRadius: r(8), objectFit: 'cover' }} />
                        <div style={{ flex: 1, padding: `0 ${r(16)}`, fontSize: r(24), color: '#5a5a5a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {it.name}
                        </div>
                        <div style={{ fontSize: r(24), color: '#5a5a5a' }}>
                          <span style={{ fontSize: r(20) }}>×</span>
                          {it.num}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', padding: r(20), borderTop: '1px solid #e9e9e9' }}>
                    <div style={{ marginLeft: 'auto', fontSize: r(20), color: '#8f8f8f' }}>{item.winning_time}</div>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>

        {hasMore && !loading && (
          <button
            type="button"
            onClick={() => void loadPage(page + 1, tab, false)}
            style={{ display: 'block', width: '100%', marginTop: r(24), border: 'none', background: 'none', color: '#8d8d8d', fontSize: r(22), cursor: 'pointer' }}
          >
            載入更多
          </button>
        )}
        {loading && <div style={{ textAlign: 'center', color: '#8d8d8d', fontSize: r(22), padding: r(24) }}>載入中...</div>}
      </div>
    </div>
  )
}
