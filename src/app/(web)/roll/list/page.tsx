'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { fetchUserInfo, getStoredToken, LoginModal, type ClientUserInfo } from '@/components/auth/login-modal'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PAGE_SIZE = 24
const NAV_HEIGHT = 60

interface TopPrize {
  goods_id: number
  name: string
  cover_pic: string
}

interface RollListItem {
  roll_id: number
  title: string
  cover_pic: string
  start_time: string
  prize_num: string
  action: string
  is_official: number
  top_list: TopPrize[]
}

interface InitConfig {
  is_open_roll: number | string
  roll_visible_level: number | string
}

const TABS = [
  { value: 1, label: '進行中' },
  { value: 0, label: '未開始' },
  { value: 2, label: '已結束' },
]

const pageStyle: CSSProperties = {
  backgroundColor: '#FFE809',
  backgroundImage: 'url(/static/images/roll-bg2.png)',
  backgroundSize: '100% auto',
  backgroundRepeat: 'repeat-y',
}

async function fetchLists(params: {
  page: number
  action: number
  keyword: string
}): Promise<{ ok: boolean, list: RollListItem[], msg: string }> {
  const qs = new URLSearchParams({
    page: String(params.page),
    page_size: String(PAGE_SIZE),
    action: String(params.action),
  })
  if (params.keyword) qs.set('keyword', params.keyword)
  const token = getStoredToken()
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  try {
    const res = await fetch(`/api/client/roll/lists?${qs}`, { cache: 'no-store', headers })
    const body = (await res.json()) as ApiResult<{ list: RollListItem[] }>
    return {
      ok: body.code === 0,
      list: body.code === 0 ? (body.data?.list ?? []) : [],
      msg: body.msg,
    }
  }
  catch {
    return { ok: false, list: [], msg: '系統繁忙,請稍後重試' }
  }
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return '00:00:00'
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function Countdown({ startTime }: { startTime: string }) {
  const [text, setText] = useState('00:00:00')
  useEffect(() => {
    function tick() {
      const target = new Date(startTime.replace(' ', 'T') + '+08:00').getTime()
      setText(formatCountdown(target - Date.now()))
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [startTime])
  return <span style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 500 }}>{text}</span>
}

// ROLL_ROOM：对齐旧 usePermission — is_open_roll + 特殊身份或 VIP>=roll_visible_level
function canCreateRoom(cfg: InitConfig | null, user: ClientUserInfo | null): boolean {
  if (!cfg || Number(cfg.is_open_roll) !== 1) return false
  if (!user) return false
  const identity = user.user_identity ?? 0
  const needLevel = Number(cfg.roll_visible_level) || 0
  if (identity === 1 || identity === 2) return true // 营销 / 主播
  return (user.vip_level || 0) >= needLevel
}

// 福利房列表：对应旧版 pagesA/pages/roll/index.vue
export default function Page() {
  const router = useRouter()
  const [tab, setTab] = useState(1)
  const [keyword, setKeyword] = useState('')
  const [appliedKeyword, setAppliedKeyword] = useState('')
  const [list, setList] = useState<RollListItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [loginOpen, setLoginOpen] = useState(false)
  const [initConfig, setInitConfig] = useState<InitConfig | null>(null)
  const [user, setUser] = useState<ClientUserInfo | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loadingRef = useRef(false)

  function showToast(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }

  async function loadPage(target: number, action: number, kw: string, replace: boolean) {
    if (loadingRef.current) return
    loadingRef.current = true
    setLoading(true)
    const res = await fetchLists({ page: target, action, keyword: kw })
    loadingRef.current = false
    setLoading(false)
    setLoaded(true)
    if (!res.ok) {
      showToast(res.msg || '系統繁忙,請稍後重試')
      return
    }
    const items = res.list.map(item => ({
      ...item,
      top_list: (item.top_list ?? []).slice(0, 3),
    }))
    setList(prev => (replace ? items : [...prev, ...items]))
    setHasMore(items.length === PAGE_SIZE)
    setPage(target)
  }

  useEffect(() => {
    void loadPage(1, tab, appliedKeyword, true)
  }, [tab, appliedKeyword])

  useEffect(() => {
    fetch('/api/client/global/initConfig', { cache: 'no-store' })
      .then(res => res.json() as Promise<ApiResult<InitConfig>>)
      .then((body) => { if (body.code === 0 && body.data) setInitConfig(body.data) })
      .catch(() => {})
    const token = getStoredToken()
    if (token) {
      void fetchUserInfo(token).then((u) => { if (u) setUser(u) })
    }
  }, [])

  function handleSearch() {
    const value = keyword.trim()
    if (!value) {
      showToast('請輸入搜索內容')
      return
    }
    setAppliedKeyword(value)
  }

  function handleClear() {
    setKeyword('')
    setAppliedKeyword('')
  }

  function requireLogin(next: () => void) {
    if (!getStoredToken()) {
      setLoginOpen(true)
      return
    }
    next()
  }

  return (
    <div className="hx-shell relative flex flex-col" style={pageStyle}>
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="relative flex h-full items-center justify-center px-[15px]">
          <button
            type="button"
            className="absolute left-[15px] flex flex-col items-center"
            style={{ gap: r(4) }}
            onClick={() => router.back()}
          >
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </button>
          <div style={{ fontSize: 17, fontWeight: 600 }}>福利房</div>
          <button
            type="button"
            className="absolute right-[15px] flex flex-col items-center"
            style={{ gap: r(4) }}
            onClick={() => requireLogin(() => router.push('/roll/record-winning'))}
          >
            <img src="/static/images/roll-record.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>中獎記錄</span>
          </button>
        </div>
      </header>

      <div style={{ paddingLeft: r(24), paddingRight: r(24) }}>
        <div
          className="flex items-center"
          style={{
            height: r(64),
            borderRadius: 999,
            background: 'rgba(255,255,255,0.55)',
            paddingLeft: r(20),
            paddingRight: r(12),
            gap: r(12),
          }}
        >
          <span style={{ fontSize: r(28) }}>🔍</span>
          <input
            value={keyword}
            maxLength={50}
            placeholder="搜索創建用戶/房間名稱"
            className="min-w-0 flex-1 bg-transparent outline-none"
            style={{ fontSize: r(26), color: '#000' }}
            onChange={e => setKeyword(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSearch() }}
          />
          {keyword
            ? (
                <button type="button" style={{ fontSize: r(24) }} onClick={handleClear}>清除</button>
              )
            : (
                <button type="button" style={{ fontSize: r(24), fontWeight: 600 }} onClick={handleSearch}>搜索</button>
              )}
        </div>
      </div>

      <div className="flex items-center" style={{ gap: r(30), padding: r(24) }}>
        {TABS.map(item => (
          <button
            key={item.value}
            type="button"
            className="flex-1 text-center"
            style={{
              borderRadius: 999,
              padding: `${r(16)} ${r(48)}`,
              fontSize: r(26),
              fontWeight: 600,
              background: tab === item.value ? '#FFE809' : '#FFF8DF',
              border: tab === item.value ? '1px solid #000' : '1px solid transparent',
            }}
            onClick={() => setTab(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        className="min-h-0 flex-1 overflow-y-auto"
        style={{ paddingBottom: r(160) }}
        onScroll={(e) => {
          const el = e.currentTarget
          if (!hasMore || loading) return
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
            void loadPage(page + 1, tab, appliedKeyword, false)
          }
        }}
      >
        <div style={{ paddingLeft: r(24), paddingRight: r(24) }}>
          <div className="grid grid-cols-3" style={{ gap: r(20) }}>
            {list.map(item => (
              <button
                key={item.roll_id}
                type="button"
                className="relative flex flex-col items-center bg-[length:100%_100%] bg-no-repeat"
                style={{
                  gap: r(10),
                  padding: r(16),
                  paddingTop: r(70),
                  backgroundImage: 'url(/static/images/roll-item-bg.png)',
                }}
                onClick={() => {
                  if (item.action !== '0') router.push(`/roll?roll_id=${item.roll_id}`)
                }}
              >
                <img
                  src={item.cover_pic}
                  alt=""
                  className="rounded-full"
                  style={{ width: r(115), height: r(115), border: '2px solid #000' }}
                />
                <div
                  className="line-clamp-1 w-full break-all text-center"
                  style={{ fontSize: r(26), fontWeight: 700 }}
                >
                  {item.title}
                </div>
                <div style={{ fontSize: r(20), fontFamily: 'Outfit, sans-serif' }}>
                  件數 {item.prize_num}
                </div>
                <div className="flex w-full items-center justify-evenly">
                  {(item.top_list.length > 0 ? item.top_list : [null]).map((it, ind) => (
                    it
                      ? (
                          <img
                            key={`${item.roll_id}-${ind}`}
                            src={it.cover_pic}
                            alt=""
                            className="rounded"
                            style={{ width: r(48), height: r(48), background: '#FFFCE8' }}
                          />
                        )
                      : (
                          <div
                            key={`${item.roll_id}-empty`}
                            style={{ width: r(48), height: r(48) }}
                          />
                        )
                  ))}
                </div>
                <div className="flex w-full items-center justify-center" style={{ height: r(70) }}>
                  {item.action === '0' && <Countdown startTime={item.start_time} />}
                  {item.action === '1' && (
                    <div
                      className="w-full rounded-full text-center text-white"
                      style={{ background: '#000', padding: `${r(14)} 0`, fontSize: r(22) }}
                    >
                      參與活動
                    </div>
                  )}
                  {item.action === '2' && (
                    <div
                      className="w-full rounded-full text-center text-white"
                      style={{ background: '#000', padding: `${r(14)} 0`, fontSize: r(22) }}
                    >
                      已結束
                    </div>
                  )}
                </div>
                {!!item.is_official && (
                  <div
                    className="absolute left-0"
                    style={{
                      top: '15%',
                      borderRadius: '0 999px 999px 0',
                      background: '#F7BD00',
                      padding: `${r(2)} ${r(10)}`,
                      fontSize: r(20),
                      fontWeight: 600,
                    }}
                  >
                    官方
                  </div>
                )}
              </button>
            ))}
          </div>
          {loading && (
            <div className="py-4 text-center" style={{ fontSize: r(24) }}>載入中...</div>
          )}
          {loaded && !loading && list.length === 0 && (
            <div className="py-8 text-center" style={{ fontSize: r(26) }}>暫無數據</div>
          )}
          {!loading && list.length > 0 && !hasMore && (
            <div className="py-3 text-center" style={{ fontSize: r(22), color: '#666' }}>沒有更多了</div>
          )}
        </div>
      </div>

      <div
        className="absolute bottom-0 left-0 right-0 box-border"
        style={{
          height: r(160),
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          background: '#FFF8DF',
          padding: r(24),
        }}
      >
        <div className="flex items-center" style={{ gap: r(20) }}>
          <button
            type="button"
            className="flex flex-col items-center"
            style={{ gap: r(4) }}
            onClick={() => requireLogin(() => router.push('/roll/record-create'))}
          >
            <img src="/static/images/roll-home.png" alt="" style={{ width: r(52), height: r(52) }} />
            <span style={{ fontSize: r(22), fontWeight: 600, lineHeight: 1 }}>創建記錄</span>
          </button>
          {canCreateRoom(initConfig, user) && (
            <button
              type="button"
              className="flex-1 text-center"
              style={{
                borderRadius: 999,
                background: '#FFE809',
                border: '1px solid #000',
                padding: `${r(22)} ${r(48)}`,
                fontSize: r(26),
                fontWeight: 600,
              }}
              onClick={() => requireLogin(() => router.push('/roll/create'))}
            >
              創建房間
            </button>
          )}
        </div>
      </div>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          const token = getStoredToken()
          if (token) void fetchUserInfo(token).then((u) => { if (u) setUser(u) })
        }}
      />
      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}
