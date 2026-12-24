'use client'

import type { UIEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const NAV_HEIGHT = 60
const PAGE_SIZE = 20
const fontOutfit = { fontFamily: 'var(--font-outfit)' } as const

const TABS = [
  { value: 'give' as const, label: '贈送記錄' },
  { value: 'receive' as const, label: '領取記錄' },
]

type PrizeItem = {
  goods_id: number
  name: string
  cover_pic: string
  num: number
}

type GiveRecordItem = {
  give_order_id: number
  create_time: string
  total_recovery_price: number
  give_user_nickname: string
  give_user_avatar: string
  receive_user_nickname: string
  receive_user_avatar: string
  prize_list: PrizeItem[]
  action: 'give' | 'receive'
}

export function GiveRecordPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [tab, setTab] = useState<'give' | 'receive'>('give')
  const [list, setList] = useState<GiveRecordItem[]>([])
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [page, setPage] = useState(1)
  const loadingRef = useRef(false)

  const load = useCallback(async (pageNum: number, action: 'give' | 'receive', reset: boolean) => {
    if (loadingRef.current) return
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    loadingRef.current = true
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        page: String(pageNum),
        page_size: String(PAGE_SIZE),
        action,
      })
      const res = await fetch(`/api/client/user/prizeGiveRecord?${qs}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        setLoginOpen(true)
        if (reset) setList([])
        setFinished(true)
        return
      }
      const json = (await res.json()) as ApiResult<{ total: number, list: GiveRecordItem[] }>
      if (json.code !== 0 || !json.data) {
        if (reset) setList([])
        setFinished(true)
        return
      }
      const rows = json.data.list ?? []
      setList(prev => (reset ? rows : [...prev, ...rows]))
      setFinished(rows.length < PAGE_SIZE)
      setPage(pageNum)
    }
    catch {
      if (reset) setList([])
      setFinished(true)
    }
    finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, tab, true)
  }, [tab, load])

  function onScroll(e: UIEvent<HTMLDivElement>) {
    if (finished || loading) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
      void load(page + 1, tab, false)
    }
  }

  function handleTabClick(value: 'give' | 'receive') {
    if (value === tab) return
    setTab(value)
    setList([])
    setFinished(false)
    setPage(1)
  }

  return (
    <div className="hx-shell" style={{ backgroundColor: '#fff', backgroundImage: 'none' }}>
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="relative flex h-full items-center justify-center" style={{ paddingLeft: 15, paddingRight: 15 }}>
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              position: 'absolute',
              left: 15,
              appearance: 'none',
              border: 'none',
              background: 'transparent',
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
          <div style={{ fontSize: r(32), fontWeight: 700 }}>贈送記錄</div>
        </div>
      </header>

      <div
        style={{
          display: 'flex',
          alignItems: 'stretch',
          flexShrink: 0,
          borderBottom: '1px solid rgba(0,0,0,0.06)',
        }}
      >
        {TABS.map(item => {
          const active = tab === item.value
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => handleTabClick(item.value)}
              style={{
                flex: 1,
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: `${r(20)} 0`,
                fontSize: r(24),
                fontWeight: active ? 600 : 400,
                color: active ? '#000' : 'rgba(0,0,0,0.5)',
                position: 'relative',
                cursor: 'pointer',
              }}
            >
              {item.label}
              {active ? (
                <span
                  style={{
                    position: 'absolute',
                    left: '30%',
                    right: '30%',
                    bottom: 0,
                    height: 2,
                    background: '#ffcb10',
                  }}
                />
              ) : null}
            </button>
          )
        })}
      </div>

      <div className="hx-scroll" style={{ backgroundColor: '#f8f8f8' }} onScroll={onScroll}>
        <div style={{ padding: r(24), display: 'flex', flexDirection: 'column', gap: r(24) }}>
          {list.map(item => (
            <div
              key={item.give_order_id}
              style={{
                borderRadius: r(12),
                background: '#fff',
                padding: r(24),
              }}
            >
              <div
                className="flex items-center justify-between"
                style={{ fontSize: r(22), color: '#7d7d7d' }}
              >
                <div className="flex items-center" style={{ gap: r(10) }}>
                  <img
                    src={tab === 'give' ? item.receive_user_avatar : item.give_user_avatar}
                    alt=""
                    className="rounded-full object-cover"
                    style={{ width: r(50), height: r(50) }}
                  />
                  <span>
                    {tab === 'give' ? item.receive_user_nickname : item.give_user_nickname}
                  </span>
                </div>
                <div style={fontOutfit}>{item.create_time}</div>
              </div>

              <div className="flex flex-col" style={{ marginTop: r(20), gap: r(20) }}>
                {(item.prize_list ?? []).map((it, ind) => (
                  <div
                    key={`${item.give_order_id}_${ind}_${it.goods_id}`}
                    className="flex"
                    style={{
                      gap: r(20),
                      borderRadius: 8,
                      padding: r(20),
                      border: '1px solid #d7d7d7',
                    }}
                  >
                    <img
                      src={it.cover_pic}
                      alt=""
                      className="object-cover"
                      style={{
                        width: r(88),
                        height: r(88),
                        borderRadius: 6,
                        border: '1px solid #f3f3f3',
                      }}
                    />
                    <div className="flex flex-1 flex-col justify-between">
                      <div
                        className="line-clamp-1 font-bold"
                        style={{ fontSize: r(24), color: '#333' }}
                      >
                        {it.name}
                      </div>
                      <div style={{ ...fontOutfit, fontSize: r(24), color: '#999' }}>
                        ×{it.num}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div
                className="flex items-center justify-end"
                style={{ marginTop: r(20), fontSize: r(26) }}
              >
                <span style={{ fontSize: r(22) }}>總價值</span>
                <div
                  className="font-semibold"
                  style={{ ...fontOutfit, marginLeft: r(10), color: '#F4A70B' }}
                >
                  <span style={{ fontSize: r(22) }}>NT$</span>
                  {item.total_recovery_price}
                </div>
              </div>
            </div>
          ))}

          {loading && list.length === 0 ? (
            <div className="text-center text-[#999]" style={{ padding: r(40), fontSize: r(24) }}>
              載入中…
            </div>
          ) : null}
          {!loading && list.length === 0 ? (
            <div className="text-center text-[#999]" style={{ padding: r(40), fontSize: r(24) }}>
              暫無資料
            </div>
          ) : null}
          {loading && list.length > 0 ? (
            <div className="text-center text-[#999]" style={{ padding: r(20), fontSize: r(22) }}>
              載入中…
            </div>
          ) : null}
          {finished && list.length > 0 ? (
            <div className="text-center text-[#999]" style={{ padding: r(20), fontSize: r(22) }}>
              沒有更多了
            </div>
          ) : null}
        </div>
      </div>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void load(1, tab, true)
        }}
      />
    </div>
  )
}
