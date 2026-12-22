'use client'

import type { CSSProperties, UIEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import { CardVip } from '@/components/vip-points/card-vip'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PAGE_SIZE = 20

type PointsRecordItem = {
  type: number
  num: string
  introduce: string
  source_id: number
  create_time: string
}

const strokeYellow: CSSProperties = {
  color: '#FFE957',
  WebkitTextStroke: '1px #000',
  paintOrder: 'stroke fill',
  fontWeight: 700,
  fontFamily: 'var(--font-outfit)',
}

export function PointsRecordModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [list, setList] = useState<PointsRecordItem[]>([])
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
      const res = await fetch(`/api/client/task/getPointsRecord?${qs}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      const json = (await res.json()) as ApiResult<{ total: number, list: PointsRecordItem[] }>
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
    setPage(1)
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

  return (
    <div style={overlay} onClick={onClose} role="presentation">
      <div
        onClick={e => e.stopPropagation()}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          maxHeight: '90vh',
        }}
      >
        <img
          src="/static/images/vip-points-record.png"
          alt=""
          style={{
            width: r(570),
            height: r(240),
            display: 'block',
            marginLeft: 'auto',
            marginRight: 'auto',
          }}
        />
        <CardVip>
          <div
            onScroll={onScroll}
            style={{
              height: '50vh',
              overflowY: 'auto',
              overflowX: 'hidden',
              borderRadius: 18,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: r(20) }}>
              {list.map((item, index) => (
                <div
                  key={`${item.create_time}-${item.source_id}-${index}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: r(20),
                    borderRadius: 16,
                    background: '#fff',
                    padding: `${r(24)} ${r(30)} ${r(24)} ${r(24)}`,
                  }}
                >
                  <div
                    style={{
                      position: 'relative',
                      width: r(102),
                      height: r(102),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        borderRadius: '999px',
                        background: '#fff9e6',
                      }}
                    />
                    <img
                      src="/static/images/monopoly-jl-3.png"
                      alt=""
                      style={{
                        position: 'relative',
                        width: r(70),
                        height: r(70),
                        objectFit: 'contain',
                      }}
                    />
                  </div>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: r(10), minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: r(10) }}>
                      <div
                        style={{
                          flex: 1,
                          fontSize: r(24),
                          fontWeight: 900,
                          color: '#000',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.introduce}
                      </div>
                      <div style={{ fontSize: r(24), ...strokeYellow }}>{`+${item.num}`}</div>
                    </div>
                    {item.create_time ? (
                      <div style={{ fontSize: r(20), color: '#999' }}>{item.create_time}</div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            {loading ? (
              <div style={{ textAlign: 'center', color: '#666', fontSize: r(22), padding: r(20) }}>
                載入中…
              </div>
            ) : null}
            {!loading && list.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#666', fontSize: r(22), paddingTop: r(60) }}>
                暫無數據
              </div>
            ) : null}
            {!loading && finished && list.length > 0 ? (
              <div style={{ textAlign: 'center', color: '#999', fontSize: r(20), padding: r(16) }}>
                沒有更多了
              </div>
            ) : null}
          </div>
        </CardVip>
        <button
          type="button"
          onClick={onClose}
          style={{
            appearance: 'none',
            border: 'none',
            background: 'transparent',
            marginTop: r(30),
            color: '#fff',
            fontSize: 34,
            lineHeight: 1,
            cursor: 'pointer',
            opacity: 0.9,
            padding: 0,
          }}
          aria-label="關閉"
        >
          ✕
        </button>
      </div>
    </div>
  )
}
