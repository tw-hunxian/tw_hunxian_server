'use client'

import type { CSSProperties, UIEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PAGE_SIZE = 10

type HistoryItem = {
  integral: number
  coin_type: number
  create_time: string
}

export function RebateHistoryModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [list, setList] = useState<HistoryItem[]>([])
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [page, setPage] = useState(1)
  const loadingRef = useRef(false)

  const load = useCallback(async (pageNum: number, reset: boolean) => {
    if (loadingRef.current) return
    const token = getStoredToken()
    if (!token) return
    loadingRef.current = true
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        page: String(pageNum),
        page_size: String(PAGE_SIZE),
      })
      const res = await fetch(`/api/client/user/getUserFlowList?${qs}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      const json = (await res.json()) as ApiResult<{ total: number, list: HistoryItem[] }>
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
    if (!open) return
    setList([])
    setFinished(false)
    void load(1, true)
  }, [open, load])

  function onScroll(e: UIEvent<HTMLDivElement>) {
    if (finished || loading) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
      void load(page + 1, false)
    }
  }

  if (!open) return null

  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 970,
    background: 'rgba(0,0,0,0.55)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }

  const stroke: CSSProperties = {
    color: '#fff',
    WebkitTextStroke: '2px #000',
    paintOrder: 'stroke fill',
    fontWeight: 600,
  }

  return (
    <div style={overlay} onClick={onClose} role="presentation">
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: r(626),
          height: r(852),
          display: 'flex',
          flexDirection: 'column',
          backgroundImage: 'url(/static/images/custom-alert-bg.png)',
          backgroundSize: '100% 100%',
          backgroundRepeat: 'no-repeat',
        }}
      >
        <div
          style={{
            ...stroke,
            fontSize: r(60),
            paddingTop: r(60),
            paddingBottom: r(60),
            paddingLeft: r(40),
          }}
        >
          歷史記錄
        </div>

        <div style={{ paddingLeft: r(40), paddingRight: r(40) }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              overflow: 'hidden',
              borderRadius: r(12),
              background: '#fff',
              border: '1px solid #000',
            }}
          >
            <div
              style={{
                ...stroke,
                width: '30%',
                background: '#ffea4b',
                padding: r(24),
                textAlign: 'center',
                fontSize: r(26),
                fontFamily: 'var(--font-outfit)',
              }}
            >
              領取紅利
            </div>
            <div
              style={{
                ...stroke,
                flex: 1,
                padding: r(24),
                textAlign: 'center',
                fontSize: r(26),
                fontFamily: 'var(--font-outfit)',
              }}
            >
              領取時間
            </div>
          </div>
        </div>

        <div
          onScroll={onScroll}
          style={{
            flex: 1,
            overflowY: 'auto',
            boxSizing: 'border-box',
            padding: `${r(10)} ${r(40)} ${r(20)}`,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: r(16), paddingTop: r(10) }}>
            {list.map((item, index) => (
              <div
                key={`${item.create_time}-${index}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  overflow: 'hidden',
                  borderRadius: r(12),
                  background: '#fff',
                  border: '1px solid #000',
                }}
              >
                <div
                  style={{
                    width: '30%',
                    padding: r(24),
                    textAlign: 'center',
                    fontSize: r(26),
                    fontFamily: 'var(--font-outfit)',
                    fontWeight: 600,
                  }}
                >
                  {item.integral}
                </div>
                <div
                  style={{
                    flex: 1,
                    padding: r(24),
                    textAlign: 'center',
                    fontSize: r(26),
                    fontFamily: 'var(--font-outfit)',
                    fontWeight: 600,
                  }}
                >
                  {item.create_time}
                </div>
              </div>
            ))}
          </div>
          {loading ? (
            <div style={{ textAlign: 'center', color: '#666', fontSize: r(22), padding: r(20) }}>載入中…</div>
          ) : null}
          {!loading && list.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#666', fontSize: r(22), paddingTop: r(60) }}>暫無數據</div>
          ) : null}
          {!loading && finished && list.length > 0 ? (
            <div style={{ textAlign: 'center', color: '#999', fontSize: r(20), padding: r(16) }}>沒有更多了</div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
