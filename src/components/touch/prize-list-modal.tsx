'use client'

import type { CSSProperties } from 'react'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PLATFORM_COIN = '水晶'

export type TouchPrizeItem = {
  touch_prize_id: number
  touch_num: number
  goods_id: number
  name: string
  cover_pic: string
  price: number
}

export function TouchPrizeListModal({
  open,
  list,
  onClose,
}: {
  open: boolean
  list: TouchPrizeItem[]
  onClose: () => void
}) {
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
          <img src="/static/images/touch-prize.png" alt="" style={{ width: r(60), height: r(60) }} />
          <span
            style={{
              fontSize: r(30),
              color: '#fff',
              fontWeight: 600,
              WebkitTextStroke: '2px #000',
              paintOrder: 'stroke fill',
            }}
          >
            獎品信息
          </span>
        </div>
        <div style={{ height: '50vh', overflowY: 'auto', padding: `0 ${r(20)} ${r(20)}` }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: r(20) }}>
            {list.map(item => (
              <div
                key={item.touch_prize_id}
                style={{
                  position: 'relative',
                  display: 'flex',
                  gap: r(16),
                  borderRadius: 12,
                  background: '#fff',
                  padding: r(16),
                  border: '2px solid #000',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    bottom: r(16),
                    right: r(20),
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: r(10),
                    opacity: 0.6,
                  }}
                >
                  <span
                    style={{
                      fontSize: r(80),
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
                  }}
                />
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: `${r(6)} 0`,
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      fontSize: r(24),
                      color: '#000',
                      fontWeight: 600,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      wordBreak: 'break-all',
                      textShadow: '0 0 4px #ffffff',
                    }}
                  >
                    {item.name}
                  </div>
                  <div style={{ fontSize: r(22), color: '#000', fontWeight: 600 }}>
                    {item.price}
                    <span style={{ fontSize: r(16) }}>{PLATFORM_COIN}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
