'use client'

import type { UIEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const NAV_HEIGHT = 60
const PAGE_SIZE = 20

type VipLevelItem = {
  vip_level_id: number
  vip_level: number
  icon: string
}

type MallPointsItem = {
  points_mall_id: number
  name: string
  cover_pic: string
  price: number
  stock: number
  vip_level: number
  is_buy: number
  type: number
}

async function authGet<T>(path: string): Promise<{ ok: boolean, unauthorized: boolean, data: T | null, msg: string }> {
  const token = getStoredToken()
  const res = await fetch(path, {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) return { ok: false, unauthorized: true, data: null, msg: '請先登入' }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false, data: body.code === 0 ? body.data : null, msg: body.msg }
}

export function VipMallPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [tabs, setTabs] = useState<VipLevelItem[]>([])
  const [tabIndex, setTabIndex] = useState(0)
  const [list, setList] = useState<MallPointsItem[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [finished, setFinished] = useState(false)
  const [page, setPage] = useState(1)
  const loadingRef = useRef(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function showToast(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }

  const leftList = useMemo(() => list.filter((_, i) => i % 2 === 0), [list])
  const rightList = useMemo(() => list.filter((_, i) => i % 2 !== 0), [list])

  const loadList = useCallback(async (pageNum: number, vipLevel: number, reset: boolean) => {
    if (loadingRef.current) return
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    loadingRef.current = true
    if (reset) setLoading(true)
    else setLoadingMore(true)
    try {
      const qs = new URLSearchParams({
        page: String(pageNum),
        page_size: String(PAGE_SIZE),
        vip_level: String(vipLevel),
        type: '0',
      })
      const res = await authGet<{ list: MallPointsItem[] }>(`/api/client/mallPoints/lists?${qs}`)
      if (res.unauthorized) {
        setLoginOpen(true)
        if (reset) setList([])
        setFinished(true)
        return
      }
      if (!res.ok || !res.data) {
        if (reset) setList([])
        setFinished(true)
        showToast(res.msg || '載入失敗')
        return
      }
      const rows = res.data.list ?? []
      setList(prev => (reset ? rows : [...prev, ...rows]))
      setFinished(rows.length < PAGE_SIZE)
      setPage(pageNum)
    }
    catch {
      if (reset) setList([])
      setFinished(true)
      showToast('系統繁忙,請稍後重試')
    }
    finally {
      loadingRef.current = false
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  const init = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    const levelRes = await authGet<VipLevelItem[]>('/api/client/vip/getLevelList')
    if (levelRes.unauthorized) {
      setLoginOpen(true)
      return
    }
    if (!levelRes.ok || !levelRes.data || levelRes.data.length === 0) {
      showToast(levelRes.msg || '載入失敗')
      return
    }
    setTabs(levelRes.data)
    setTabIndex(0)
    await loadList(1, levelRes.data[0].vip_level, true)
  }, [loadList])

  useEffect(() => {
    void init()
  }, [init])

  function handleTabChange(index: number) {
    if (index === tabIndex || !tabs[index]) return
    setTabIndex(index)
    setList([])
    setFinished(false)
    void loadList(1, tabs[index].vip_level, true)
  }

  function handleScroll(e: UIEvent<HTMLDivElement>) {
    if (finished || loading || loadingMore || loadingRef.current) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight < el.scrollHeight - 80) return
    const vipLevel = tabs[tabIndex]?.vip_level
    if (vipLevel === undefined) return
    void loadList(page + 1, vipLevel, false)
  }

  return (
    <div
      className="hx-shell"
      style={{
        backgroundColor: '#f4f3f3',
        backgroundImage: "url('/static/images/my-bg-new.png')",
        backgroundSize: 'cover',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div
          className="relative flex h-full items-center justify-center"
          style={{ paddingLeft: 15, paddingRight: 15 }}
        >
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              position: 'absolute',
              left: 15,
              top: '50%',
              transform: 'translateY(-50%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: r(4),
              cursor: 'pointer',
              padding: 0,
            }}
          >
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </button>
          <img
            src="/static/images/vip-mall.png"
            alt="商城"
            style={{ height: r(70), width: r(230), objectFit: 'contain' }}
          />
        </div>
      </header>

      <div
        className="z-1 flex flex-1 flex-col overflow-hidden"
        style={{
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          background: '#fff',
          border: '1px solid #000',
          paddingTop: r(10),
        }}
      >
        <div className="flex items-stretch" style={{ paddingBottom: r(6) }}>
          <div
            className="flex flex-1 overflow-x-auto"
            style={{ gap: r(12), padding: `${r(12)} ${r(20)}` }}
          >
            {tabs.map((item, index) => {
              const active = index === tabIndex
              return (
                <button
                  key={item.vip_level_id}
                  type="button"
                  onClick={() => handleTabChange(index)}
                  className="relative box-border flex shrink-0 items-center"
                  style={{
                    gap: r(6),
                    borderRadius: 999,
                    background: active ? '#FFEA4B' : '#fff',
                    color: active ? '#000' : '#999',
                    border: active ? '1px solid #000' : '1px solid #cccccc',
                    padding: `${r(12)} ${r(20)}`,
                    fontSize: r(24),
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontFamily: 'Outfit, OutfitMedium, sans-serif', whiteSpace: 'nowrap' }}>
                    VIP
                    {item.vip_level}
                  </span>
                  {active && (
                    <>
                      <img src="/static/images/home-tab-star.png" alt="" style={{ width: r(27), height: r(27) }} />
                      <span
                        style={{
                          position: 'absolute',
                          left: '50%',
                          top: '100%',
                          width: 0,
                          height: 0,
                          borderLeft: '6px solid transparent',
                          borderRight: '6px solid transparent',
                          borderTop: '6px solid #000',
                          transform: 'translateX(-50%)',
                        }}
                      />
                    </>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto" onScroll={handleScroll}>
          <div style={{ padding: `${r(8)} ${r(24)} ${r(24)}`, paddingBottom: r(40) }}>
            <div className="flex" style={{ gap: r(24) }}>
              <div className="flex flex-1 flex-col" style={{ gap: r(24) }}>
                {leftList.map(item => (
                  <MallPointsCard
                    key={`${item.points_mall_id}-l`}
                    item={item}
                    onClick={() => router.push(`/mall/points?points_mall_id=${item.points_mall_id}`)}
                  />
                ))}
              </div>
              <div className="flex flex-1 flex-col" style={{ gap: r(24) }}>
                {rightList.map(item => (
                  <MallPointsCard
                    key={`${item.points_mall_id}-r`}
                    item={item}
                    onClick={() => router.push(`/mall/points?points_mall_id=${item.points_mall_id}`)}
                  />
                ))}
              </div>
            </div>

            {loading && (
              <div style={{ textAlign: 'center', color: '#999', padding: 24, fontSize: r(24) }}>載入中…</div>
            )}
            {!loading && list.length === 0 && (
              <div style={{ textAlign: 'center', color: '#999', padding: 48, fontSize: r(24) }}>暫無商品</div>
            )}
            {loadingMore && (
              <div style={{ textAlign: 'center', color: '#999', padding: 16, fontSize: r(22) }}>載入更多…</div>
            )}
            {!loading && !loadingMore && finished && list.length > 0 && (
              <div style={{ textAlign: 'center', color: '#ccc', padding: 16, fontSize: r(22) }}>沒有更多了</div>
            )}
          </div>
        </div>
      </div>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void init()
        }}
      />
      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}

function MallPointsCard({ item, onClick }: { item: MallPointsItem, onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative box-border w-full bg-cover bg-no-repeat text-left"
      style={{
        appearance: 'none',
        border: 'none',
        backgroundImage: "url('/static/images/mallPoints-item-bg.png')",
        backgroundSize: '100% 100%',
        padding: `${r(50)} ${r(20)} 0`,
        cursor: 'pointer',
      }}
    >
      <img
        src="/static/images/home-item-ma.png"
        alt=""
        style={{ position: 'absolute', left: r(20), top: r(12), height: r(24), width: r(68) }}
      />
      <div className="relative w-full" style={{ paddingBottom: '100%' }}>
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ borderRadius: 12, background: '#000', border: '1px solid #000' }}
        >
          <img
            src={item.cover_pic || '/static/images/placeholder.png'}
            alt=""
            className="size-full object-cover"
            style={{ background: '#fff' }}
          />
          <div
            className="absolute bottom-0 right-0 flex items-center justify-center bg-cover bg-center bg-no-repeat"
            style={{
              height: r(64),
              width: r(117),
              backgroundImage: "url('/static/images/mallPoints-item-vip-bg.png')",
            }}
          >
            <span
              className="hx-vip-stroke"
              data-text={`VIP${item.vip_level}`}
              style={{
                fontFamily: 'Outfit, OutfitMedium, sans-serif',
                fontSize: r(30),
                fontWeight: 600,
                color: '#fff',
              }}
            >
              VIP
              {item.vip_level}
            </span>
          </div>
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
          }}
        >
          {item.name}
        </div>
        <div className="flex items-center" style={{ height: r(80) }}>
          <div className="flex">
            <div className="mr-1.5 flex flex-col items-center">
              <img src="/static/images/monopoly-jl-3.png" alt="" style={{ width: r(26), height: r(26) }} />
              <div style={{ marginTop: 2, height: r(8), width: r(32), borderRadius: 999, background: '#FFD54B' }} />
            </div>
            <div
              style={{
                fontFamily: 'Outfit, OutfitMedium, sans-serif',
                fontSize: r(28),
                fontWeight: 600,
                lineHeight: 1,
              }}
            >
              {item.price}
            </div>
          </div>
          <div
            className="ml-auto"
            style={{
              fontFamily: 'Outfit, OutfitMedium, sans-serif',
              height: r(44),
              borderRadius: 999,
              background: '#FFEA4B',
              padding: `0 ${r(14)}`,
              fontSize: r(24),
              lineHeight: r(44),
              border: '1px solid #000',
            }}
          >
            庫存
            {item.stock}
            個
          </div>
        </div>
      </div>
    </button>
  )
}
