'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { COIN_UNIT } from '@/lib/home-mock'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PAGE_SIZE = 20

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

type FansItem = {
  nickname: string
  code: string
  crystal_flow: number
  recharge: number
}

function formatDate(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

async function authGet<T>(path: string): Promise<{ ok: boolean, unauthorized: boolean, data: T | null, msg?: string }> {
  const token = getStoredToken()
  const res = await fetch(path, {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) return { ok: false, unauthorized: true, data: null }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false, data: body.code === 0 ? body.data : null, msg: body.msg }
}

// 对应旧版 pagesA/pages/fans/index.vue
export function FansPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [coinUnit, setCoinUnit] = useState(COIN_UNIT)
  const [totalFans, setTotalFans] = useState(0)
  const [todayNew, setTodayNew] = useState(0)
  const [code, setCode] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [list, setList] = useState<FansItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const minDate = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return formatDate(d)
  }, [])
  const maxDate = useMemo(() => formatDate(new Date()), [])

  const dateRangeLabel = startDate && endDate ? `${startDate} ~ ${endDate}` : '日期範圍'

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 1500)
  }

  async function loadStatistics() {
    const res = await authGet<{ total_fans: number, today_new_fans: number }>('/api/client/fans/statistics')
    if (res.unauthorized) {
      setLoginOpen(true)
      return
    }
    if (!res.ok) {
      showToast(res.msg || '加載失敗')
      return
    }
    setTotalFans(res.data?.total_fans ?? 0)
    setTodayNew(res.data?.today_new_fans ?? 0)
  }

  async function loadList(target: number, filters?: { code: string, startDate: string, endDate: string }) {
    const f = filters ?? { code, startDate, endDate }
    setLoading(true)
    const qs = new URLSearchParams({ page: String(target), page_size: String(PAGE_SIZE) })
    if (f.code.trim()) qs.set('code', f.code.trim())
    if (f.startDate && f.endDate) {
      qs.set('start_date', `${f.startDate} 00:00:00`)
      qs.set('end_date', `${f.endDate} 23:59:59`)
    }
    const res = await authGet<{ list: FansItem[] }>(`/api/client/fans/consumption?${qs}`)
    setLoading(false)
    setLoaded(true)
    if (res.unauthorized) {
      setLoginOpen(true)
      return
    }
    if (!res.ok) {
      showToast(res.msg || '加載失敗')
      return
    }
    const items = res.data?.list ?? []
    setList(prev => (target === 1 ? items : [...prev, ...items]))
    setHasMore(items.length === PAGE_SIZE)
    setPage(target)
  }

  useEffect(() => {
    if (!getStoredToken()) {
      setLoginOpen(true)
      setLoaded(true)
      return
    }
    fetch('/api/client/global/initConfig', { cache: 'no-store' })
      .then(res => res.json() as Promise<ApiResult<{ integral_name?: string }>>)
      .then((body) => {
        if (body.code === 0 && body.data?.integral_name) setCoinUnit(body.data.integral_name)
      })
      .catch(() => {})
    void loadStatistics()
    void loadList(1)
  }, [])

  function handleSearch() {
    void loadList(1)
  }

  function handleReset() {
    setCode('')
    setStartDate('')
    setEndDate('')
    // 重置后立即搜：与旧版 resetFilter → listReload 一致
    void loadList(1, { code: '', startDate: '', endDate: '' })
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
        <div style={navTitleStyle}>粉絲情況</div>
      </header>

      <div style={{ margin: r(20), padding: `${r(20)} 0`, background: '#fff', borderRadius: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-evenly' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ color: '#ffd225', fontSize: 24, fontWeight: 600 }}>{totalFans}</div>
            <div style={{ fontSize: 12, color: '#999' }}>粉絲總數</div>
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ color: '#ffd225', fontSize: 24, fontWeight: 600 }}>{todayNew}</div>
            <div style={{ fontSize: 12, color: '#999' }}>今日新增</div>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: r(16), padding: `0 ${r(24)}` }}>
        <div style={{ display: 'flex', gap: r(16) }}>
          <div style={{ flex: 1, background: '#fff', borderRadius: 4, padding: `0 ${r(16)}` }}>
            <input
              value={code}
              onChange={e => setCode(e.target.value)}
              placeholder="粉絲編號"
              style={{ width: '100%', height: 40, border: 'none', outline: 'none', fontSize: r(26), background: 'transparent' }}
            />
          </div>
          <div style={{ flex: 2, background: '#fff', borderRadius: 4, padding: `${r(8)} ${r(16)}`, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: r(22), color: '#bfbfbf' }}>{dateRangeLabel}</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input type="date" min={minDate} max={maxDate} value={startDate} onChange={e => setStartDate(e.target.value)} style={{ flex: 1, border: 'none', fontSize: 12 }} />
              <input type="date" min={minDate} max={maxDate} value={endDate} onChange={e => setEndDate(e.target.value)} style={{ flex: 1, border: 'none', fontSize: 12 }} />
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: r(16) }}>
          <button type="button" onClick={handleSearch} style={{ flex: 1, height: 36, border: 'none', background: '#FFCB10', borderRadius: 4, cursor: 'pointer' }}>搜索</button>
          <button type="button" onClick={handleReset} style={{ flex: 1, height: 36, border: 'none', background: '#f0f0f0', borderRadius: 4, cursor: 'pointer' }}>重置</button>
        </div>
      </div>

      <div className="hx-scroll" style={{ padding: r(24) }}>
        {list.map((item, index) => (
          <div key={`${item.code}-${index}`} style={{ padding: r(24), marginBottom: r(20), background: '#fff', borderRadius: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: r(16), borderBottom: '1px solid #f5f5f5' }}>
              <div style={{ fontSize: r(32), fontWeight: 500, color: '#333' }}>{item.nickname}</div>
              <div style={{ fontSize: r(22), color: '#999' }}>{`編號：${item.code}`}</div>
            </div>
            <div style={{ paddingTop: r(16) }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: r(16) }}>
                <span style={{ fontSize: r(26), color: '#666' }}>水晶流水</span>
                <span style={{ fontSize: r(28), fontWeight: 500, color: '#ff6b6b' }}>{`${item.crystal_flow} ${coinUnit}`}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: r(26), color: '#666' }}>充值流水</span>
                <span style={{ fontSize: r(28), fontWeight: 500, color: '#2ed573' }}>{`${item.recharge} ${coinUnit}`}</span>
              </div>
            </div>
          </div>
        ))}

        {loaded && !loading && list.length === 0 && (
          <div style={{ textAlign: 'center', color: '#939393', fontSize: 14, marginTop: 40 }}>暫無數據</div>
        )}
        {loading && <div style={{ textAlign: 'center', color: '#939393', fontSize: 14 }}>加載中...</div>}
        {!loading && hasMore && (
          <button type="button" onClick={() => loadList(page + 1)} style={{ display: 'block', margin: '12px auto', background: 'none', border: 'none', color: '#939393', cursor: 'pointer' }}>
            加載更多
          </button>
        )}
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
        onLoggedIn={() => {
          setLoginOpen(false)
          void loadStatistics()
          void loadList(1)
        }}
      />
    </div>
  )
}
