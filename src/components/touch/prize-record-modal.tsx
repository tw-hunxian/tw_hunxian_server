'use client'

import type { CSSProperties, UIEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

type RecordItem = {
  touch_order_id: number
  goods_id: number
  sort_num: number
  create_time: string
  name: string
  cover_pic: string
  touch_num: number
  nickname: string
  avatar: string
  badge_pic?: string
}

export function TouchPrizeRecordModal({
  open,
  touchId,
  onClose,
}: {
  open: boolean
  touchId: number
  onClose: () => void
}) {
  const [list, setList] = useState<RecordItem[]>([])
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [page, setPage] = useState(1)
  const maxIdRef = useRef(0)
  const loadingRef = useRef(false)

  const load = useCallback(async (pageNum: number, reset: boolean) => {
    if (loadingRef.current || touchId < 1) return
    loadingRef.current = true
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        page: String(pageNum),
        page_size: '20',
        touch_id: String(touchId),
      })
      if (!reset && maxIdRef.current > 0) qs.set('scale', String(maxIdRef.current))
      const res = await fetch(`/api/client/touch/getPrizeList?${qs}`, { cache: 'no-store' })
      const json = (await res.json()) as ApiResult<{ total: number, list: RecordItem[] }>
      if (json.code !== 0 || !json.data) {
        if (reset) setList([])
        setFinished(true)
        return
      }
      const rows = json.data.list ?? []
      if (pageNum === 1) {
        maxIdRef.current = rows.reduce((m, i) => Math.max(m, i.touch_order_id), 0)
      }
      setList(prev => (reset ? rows : [...prev, ...rows]))
      setFinished(rows.length < 20)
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
  }, [touchId])

  useEffect(() => {
    if (!open || touchId < 1) return
    maxIdRef.current = 0
    setList([])
    setFinished(false)
    void load(1, true)
  }, [open, touchId, load])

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

  return (
    <div style={overlay} onClick={onClose} role="presentation">
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '90vw',
          borderRadius: r(20),
          background: 'url(/static/images/touch-bg.png) center / cover no-repeat',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: r(10), padding: r(20) }}>
          <img src="/static/images/touch-record.png" alt="" style={{ width: r(60), height: r(60) }} />
          <span
            style={{
              fontSize: r(30),
              color: '#fff',
              fontWeight: 600,
              WebkitTextStroke: '2px #000',
              paintOrder: 'stroke fill',
            }}
          >
            中獎記錄
          </span>
        </div>
        <div
          onScroll={onScroll}
          style={{ height: '50vh', overflowY: 'auto', padding: `0 ${r(20)} ${r(20)}` }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: r(20) }}>
            {list.map(item => (
              <div
                key={item.touch_order_id}
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  gap: r(16),
                  overflow: 'hidden',
                  borderRadius: 12,
                  background: '#fff',
                  padding: r(20),
                  border: '2px solid #000',
                }}
              >
                {item.badge_pic ? (
                  <img
                    src={item.badge_pic}
                    alt=""
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : null}
                <img
                  src={item.cover_pic}
                  alt=""
                  style={{
                    width: r(120),
                    height: r(120),
                    borderRadius: r(10),
                    background: '#f2f2f2',
                    objectFit: 'cover',
                    flexShrink: 0,
                    position: 'relative',
                  }}
                />
                <div
                  style={{
                    position: 'relative',
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: r(14),
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      fontSize: r(24),
                      fontWeight: 700,
                      color: item.badge_pic ? '#fff' : '#000',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      ...(item.badge_pic
                        ? { WebkitTextStroke: '2px #000', paintOrder: 'stroke fill' as const }
                        : null),
                    }}
                  >
                    {item.name}
                  </div>
                  <div
                    style={{
                      fontSize: r(20),
                      fontWeight: 700,
                      color: '#febe1c',
                      ...(item.badge_pic
                        ? { WebkitTextStroke: '2px #000', paintOrder: 'stroke fill' as const }
                        : null),
                    }}
                  >
                    {item.nickname}
                  </div>
                  <div
                    style={{
                      fontSize: r(22),
                      color: item.badge_pic ? '#fff' : '#999',
                      ...(item.badge_pic
                        ? { WebkitTextStroke: '2px #000', paintOrder: 'stroke fill' as const }
                        : null),
                    }}
                  >
                    {item.create_time}
                  </div>
                </div>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'baseline', gap: r(10) }}>
                  <span
                    style={{
                      fontSize: r(70),
                      color: '#febe1c',
                      fontWeight: 600,
                      fontStyle: 'italic',
                      lineHeight: 1,
                      WebkitTextStroke: '2px #000',
                      paintOrder: 'stroke fill',
                    }}
                  >
                    {item.touch_num}
                  </span>
                  <span
                    style={{
                      fontSize: r(26),
                      color: '#febe1c',
                      fontWeight: 600,
                      fontStyle: 'italic',
                      WebkitTextStroke: '2px #000',
                      paintOrder: 'stroke fill',
                    }}
                  >
                    碰
                  </span>
                </div>
              </div>
            ))}
          </div>
          {loading ? (
            <div style={{ textAlign: 'center', color: '#fff', fontSize: r(22), padding: r(20) }}>載入中…</div>
          ) : null}
          {!loading && list.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#fff', fontSize: r(22), padding: r(40) }}>暫無記錄</div>
          ) : null}
          {finished && list.length > 0 ? (
            <div style={{ textAlign: 'center', color: '#ccc', fontSize: r(20), padding: r(16) }}>沒有更多了</div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
