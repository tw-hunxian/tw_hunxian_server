'use client'

import type { CSSProperties } from 'react'
import { useEffect, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (n: number) => `calc(${n} * var(--rpx))`
const POINTS_NAME = '積分'
const PLATFORM_COIN = '水晶'

export type MonopolyGridDetail = {
  grid_num: number
  num: number
  type: number
  value: number
  boundless_id?: number
  cover_pic?: string
  name?: string
  price?: string
  attr_type?: number
  attr_value?: number
  expire_day?: number
  expire_type?: number
  min_price?: string
}

type PrizeDetailModalProps = {
  open: boolean
  monopolyId: number
  gridNum: number
  onClose: () => void
  onUnauthorized?: () => void
}

function PrizeCard({ item }: { item: MonopolyGridDetail }) {
  const strokeWhite: CSSProperties = {
    color: '#fff',
    WebkitTextStroke: '1px #000',
    paintOrder: 'stroke fill',
    fontWeight: 700,
  }

  let imageSrc = '/static/images/monopoly-jl-7.png'
  let label = ''
  let showCount = false
  let countText = ''
  let imageSize: 'sm' | 'lg' = 'sm'

  if (item.type === 1) {
    imageSrc = '/static/images/monopoly-jl-7.png'
    label = `前進${item.value}步`
  }
  else if (item.type === 2) {
    imageSrc = '/static/images/monopoly-jl-7.png'
    label = `後退${item.value}步`
  }
  else if (item.type === 3) {
    imageSrc = '/static/images/monopoly-jl-3.png'
    label = `${item.value}${POINTS_NAME}`
  }
  else if (item.type === 4) {
    imageSrc = '/static/images/monopoly-jl-4.png'
    label = `${item.value}${PLATFORM_COIN}`
  }
  else if (item.type === 5) {
    imageSrc = item.cover_pic || '/static/images/monopoly-jl-5.png'
    label = item.name || ''
    showCount = true
    countText = `×${item.num}`
    imageSize = 'lg'
  }
  else if (item.type === 6) {
    imageSrc = '/static/images/monopoly-jl-6.png'
    label = item.name || ''
    showCount = true
    countText = `×${item.num}`
  }
  else if (item.type === 7) {
    imageSrc = '/static/images/monopoly-jl-7.png'
    label = `遊戲次數+${item.value}`
  }
  else if (item.type === 8) {
    imageSrc = item.cover_pic || '/static/images/monopoly-jl-8.png'
    label = item.name || ''
    showCount = true
    countText = `免費抽數×${item.num}`
    imageSize = 'lg'
  }

  const boxSize = imageSize === 'lg' ? r(340) : r(230)

  return (
    <div
      style={{
        height: r(542),
        width: r(400),
        display: 'flex',
        flexDirection: 'column',
        backgroundImage: 'url(/static/images/monopoly-open-prize.png)',
        backgroundSize: '100% 100%',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: imageSize === 'lg' ? 'flex-end' : 'center',
          justifyContent: 'center',
          paddingTop: imageSize === 'lg' ? 0 : r(50),
        }}
      >
        <div
          style={{
            position: 'relative',
            width: boxSize,
            height: boxSize,
            marginBottom: imageSize === 'lg' ? r(10) : 0,
          }}
        >
          <img
            src={imageSrc}
            alt=""
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              borderRadius: 16,
            }}
          />
          {showCount ? (
            <span
              style={{
                position: 'absolute',
                bottom: r(20),
                right: r(20),
                whiteSpace: 'nowrap',
                fontSize: item.type === 8 ? r(28) : r(36),
                ...strokeWhite,
              }}
            >
              {countText}
            </span>
          ) : null}
        </div>
      </div>
      <div
        style={{
          boxSizing: 'border-box',
          height: r(126),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingLeft: r(40),
          paddingRight: r(40),
          color: '#fff',
        }}
      >
        <div
          style={{
            fontFamily: 'var(--font-outfit)',
            fontSize: r(26),
            maxWidth: '100%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {label}
        </div>
      </div>
    </div>
  )
}

export function PrizeDetailModal({
  open,
  monopolyId,
  gridNum,
  onClose,
  onUnauthorized,
}: PrizeDetailModalProps) {
  const [prizeList, setPrizeList] = useState<MonopolyGridDetail[]>([])
  const [slide, setSlide] = useState(0)

  useEffect(() => {
    if (!open) {
      setPrizeList([])
      setSlide(0)
      return
    }
    const token = getStoredToken()
    const headers: Record<string, string> = {}
    if (token) headers.Authorization = `Bearer ${token}`

    void (async () => {
      try {
        const qs = new URLSearchParams({
          monopoly_id: String(monopolyId),
          grid_num: String(gridNum),
        })
        const res = await fetch(`/api/client/monopoly/getGridDetail?${qs}`, {
          cache: 'no-store',
          headers,
        })
        const json = (await res.json()) as ApiResult<{ list: MonopolyGridDetail[] }>
        if (json.code === 400004) {
          onUnauthorized?.()
          return
        }
        if (json.code === 0 && json.data) {
          setPrizeList(json.data.list ?? [])
        }
      }
      catch {
        setPrizeList([])
      }
    })()
  }, [open, monopolyId, gridNum, onUnauthorized])

  // 多奖品时自动轮播
  useEffect(() => {
    if (!open || prizeList.length <= 1) return
    const t = window.setInterval(() => {
      setSlide(prev => (prev + 1) % prizeList.length)
    }, 5000)
    return () => window.clearInterval(t)
  }, [open, prizeList.length])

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

  const vw = 'min(100vw, 750px)'

  return (
    <div style={overlay} role="presentation">
      <style>{`
        @keyframes hx-mono-flash {
          0% { opacity: 1; }
          25% { transform: rotate(-2deg); }
          50% { opacity: 0.6; }
          75% { transform: rotate(2deg); }
          100% { opacity: 1; }
        }
      `}</style>
      <div
        onClick={e => e.stopPropagation()}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: r(50),
        }}
      >
        <div
          style={{
            position: 'relative',
            height: vw,
            width: vw,
            maxWidth: '100vw',
            maxHeight: '100vw',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundImage: 'url(/static/images/monopoly-open-bg.png)',
            backgroundSize: 'cover',
            backgroundRepeat: 'no-repeat',
          }}
        >
          <img
            src="/static/images/monopoly-open-linear.png"
            alt=""
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              animation: 'hx-mono-flash 4s infinite',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'relative',
              zIndex: 1,
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {prizeList.length > 0 ? (
              <PrizeCard item={prizeList[slide] ?? prizeList[0]} />
            ) : null}
          </div>
          {prizeList.length > 1 ? (
            <div
              style={{
                position: 'absolute',
                bottom: r(24),
                left: 0,
                right: 0,
                display: 'flex',
                justifyContent: 'center',
                gap: r(10),
                zIndex: 2,
              }}
            >
              {prizeList.map((_, i) => (
                <span
                  key={i}
                  style={{
                    width: r(12),
                    height: r(12),
                    borderRadius: '999px',
                    background: i === slide ? '#fff' : 'rgba(255,255,255,0.4)',
                  }}
                />
              ))}
            </div>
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
