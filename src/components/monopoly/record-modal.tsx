'use client'

import type { CSSProperties, UIEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (n: number) => `calc(${n} * var(--rpx))`
const PAGE_SIZE = 20
const POINTS_NAME = '積分'
const PLATFORM_COIN = '水晶'

export type MonopolyUserGameRecord = {
  activity_num?: string | number
  boundless_id?: number
  cover_pic: string
  create_time: string
  game_id: number
  monopoly_log_id: number
  goods_id: number
  name: string
  num: number
  price: number | string
  type: number
  type_name: string
  value: number | string
}

type RecordModalProps = {
  open: boolean
  monopolyId: number
  onClose: () => void
  onUnauthorized?: () => void
}

function formatTime(raw: string) {
  if (!raw) return ''
  const d = new Date(raw.includes('T') || raw.includes('-') ? raw.replace(/-/g, '/') : raw)
  if (Number.isNaN(d.getTime())) {
    // 已是 YYYY-MM-DD HH:mm:ss 时直接截到分钟
    return raw.length >= 16 ? raw.slice(0, 16) : raw
  }
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function getNameIcon(item: MonopolyUserGameRecord) {
  const iconList = [
    { type: 0, name: '無獎勵', icon: '/static/images/monopoly-jl-7.png' },
    { type: 1, name: '步數增加', icon: '/static/images/monopoly-jl-7.png' },
    { type: 2, name: '步數減退', icon: '/static/images/monopoly-jl-7.png' },
    { type: 3, name: POINTS_NAME, icon: '/static/images/monopoly-jl-3.png' },
    { type: 4, name: PLATFORM_COIN, icon: '/static/images/monopoly-jl-4.png' },
    { type: 5, name: item.name, icon: '/static/images/monopoly-jl-5.png' },
    { type: 6, name: item.name, icon: '/static/images/monopoly-jl-6.png' },
    { type: 7, name: '抽獎次數', icon: '/static/images/monopoly-jl-7.png' },
    { type: 8, name: item.name, icon: '/static/images/monopoly-jl-8.png' },
    { type: 9, name: '盲盒幣', icon: '/static/images/monopoly-jl-4.png' },
  ]
  const check = iconList.find(it => it.type === item.type)
  return { name: check?.name ?? item.name, icon: check?.icon ?? '/static/images/monopoly-jl-7.png' }
}

export function RecordModal({ open, monopolyId, onClose, onUnauthorized }: RecordModalProps) {
  const router = useRouter()
  const [list, setList] = useState<MonopolyUserGameRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [page, setPage] = useState(1)
  const loadingRef = useRef(false)

  const load = useCallback(async (pageNum: number, reset: boolean) => {
    if (loadingRef.current || monopolyId < 1) return
    const token = getStoredToken()
    if (!token) {
      onUnauthorized?.()
      return
    }
    loadingRef.current = true
    setLoading(true)
    try {
      const res = await fetch('/api/client/monopoly/userGameRecord', {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          monopoly_id: monopolyId,
          page: pageNum,
          page_size: PAGE_SIZE,
        }),
      })
      const json = (await res.json()) as ApiResult<MonopolyUserGameRecord[] | { list: MonopolyUserGameRecord[] }>
      if (json.code === 400004) {
        onUnauthorized?.()
        return
      }
      if (json.code !== 0 || json.data == null) {
        if (reset) setList([])
        setFinished(true)
        return
      }
      const rows = Array.isArray(json.data) ? json.data : (json.data.list ?? [])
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
  }, [monopolyId, onUnauthorized])

  useEffect(() => {
    if (!open || monopolyId < 1) return
    setList([])
    setFinished(false)
    setPage(1)
    void load(1, true)
  }, [open, monopolyId, load])

  function onScroll(e: UIEvent<HTMLDivElement>) {
    if (finished || loading) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
      void load(page + 1, false)
    }
  }

  function handleUse(item: MonopolyUserGameRecord) {
    // type===8 且尚有無限賞次數 → 跳轉無限賞帶活動參數
    router.push(
      `/boundless?box_id=${item.boundless_id}&activity_num=${item.activity_num}&monopoly_log_id=${item.monopoly_log_id ?? 0}`,
    )
    onClose()
  }

  if (!open) return null

  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 980,
    background: 'rgba(0,0,0,0.55)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }

  const strokeWhite: CSSProperties = {
    color: '#fff',
    WebkitTextStroke: '1px #000',
    paintOrder: 'stroke fill',
    fontWeight: 600,
  }

  return (
    <div style={overlay} onClick={onClose} role="presentation">
      <div
        onClick={e => e.stopPropagation()}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: r(50),
          maxHeight: '90vh',
        }}
      >
        <img
          src="/static/images/monopoly-record.png"
          alt="中獎紀錄"
          style={{ height: r(240), width: r(570), display: 'block' }}
        />

        <div
          onScroll={onScroll}
          style={{
            height: '50vh',
            overflowY: 'auto',
            overflowX: 'hidden',
            width: '100%',
            maxWidth: r(580),
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: r(30),
              justifyItems: 'center',
            }}
          >
            {list.map((item, index) => {
              const meta = getNameIcon(item)
              const showValue = item.type === 3 || item.type === 4 || item.type === 7 || item.type === 9
              return (
                <div
                  key={`${item.monopoly_log_id}-${index}`}
                  style={{
                    boxSizing: 'border-box',
                    height: r(390),
                    width: r(266),
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: r(14),
                    backgroundImage: 'url(/static/images/monopoly-record-item.png)',
                    backgroundSize: 'cover',
                    backgroundRepeat: 'no-repeat',
                    padding: r(20),
                  }}
                >
                  <div
                    style={{
                      position: 'relative',
                      marginBottom: r(10),
                      width: r(120),
                      height: r(120),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: '999px',
                      background: '#FCC300',
                    }}
                  >
                    <img
                      src={meta.icon}
                      alt=""
                      style={{ width: r(80), height: r(80), objectFit: 'contain' }}
                    />
                    {showValue ? (
                      <span
                        style={{
                          position: 'absolute',
                          left: '50%',
                          bottom: r(-8),
                          transform: 'translateX(-50%)',
                          fontFamily: 'var(--font-outfit)',
                          fontSize: r(22),
                          ...strokeWhite,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        +{item.value}
                      </span>
                    ) : null}
                  </div>
                  <div
                    style={{
                      fontSize: r(24),
                      color: '#000',
                      fontWeight: 600,
                      maxWidth: '100%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {meta.name}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-outfit)',
                      fontSize: r(22),
                      lineHeight: 1,
                    }}
                  >
                    {formatTime(item.create_time)}
                  </div>

                  {item.type === 8 ? (
                    Number(item.activity_num) > 0 ? (
                      <button
                        type="button"
                        onClick={() => handleUse(item)}
                        style={{
                          appearance: 'none',
                          border: 'none',
                          borderRadius: 999,
                          background: '#000',
                          color: '#fff',
                          fontSize: r(24),
                          fontWeight: 600,
                          padding: `${r(12)} ${r(36)}`,
                          cursor: 'pointer',
                        }}
                      >
                        去使用
                      </button>
                    ) : (
                      <div
                        style={{
                          borderRadius: 999,
                          background: '#999',
                          color: '#fff',
                          fontSize: r(24),
                          fontWeight: 600,
                          padding: `${r(12)} ${r(36)}`,
                        }}
                      >
                        已使用
                      </div>
                    )
                  ) : (
                    <div style={{ opacity: 0, fontSize: r(24), padding: `${r(12)} ${r(36)}` }}>---</div>
                  )}
                </div>
              )
            })}
          </div>
          {loading ? (
            <div style={{ textAlign: 'center', color: '#fff', padding: r(20), fontSize: r(24) }}>載入中...</div>
          ) : null}
          {!loading && list.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#fff', padding: r(40), fontSize: r(24) }}>暫無資料</div>
          ) : null}
          {finished && list.length > 0 ? (
            <div style={{ textAlign: 'center', color: '#fff', padding: r(16), fontSize: r(22) }}>沒有更多了</div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            appearance: 'none',
            border: 'none',
            background: 'transparent',
            padding: 0,
            cursor: 'pointer',
            position: 'relative',
            height: r(88),
            width: r(319),
          }}
        >
          <img
            src="/static/images/custom-open-btn-again-notext.png"
            alt=""
            style={{ width: '100%', height: '100%', display: 'block' }}
          />
          <span
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              paddingBottom: 4,
              fontSize: r(28),
              color: '#000',
              fontWeight: 600,
            }}
          >
            知道了
          </span>
        </button>
      </div>
    </div>
  )
}
