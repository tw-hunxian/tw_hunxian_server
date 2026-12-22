'use client'

import type { CSSProperties } from 'react'
import { useEffect, useState } from 'react'

const r = (value: number) => `calc(${value} * var(--rpx))`

export type TouchWishItem = {
  wish_digit: number
  icon: string
}

export function SelectWishDigit({
  open,
  list,
  onSelect,
  onToast,
}: {
  open: boolean
  list: TouchWishItem[]
  onSelect: (item: TouchWishItem) => void
  onToast: (msg: string) => void
}) {
  const [picked, setPicked] = useState<TouchWishItem | null>(null)

  useEffect(() => {
    if (open) setPicked(null)
  }, [open])

  if (!open) return null

  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 960,
    background: 'rgba(0,0,0,0.55)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: r(24),
  }

  return (
    <div style={overlay} role="dialog" aria-modal>
      <div style={{ position: 'relative', height: r(244), marginBottom: -1 }}>
        <img
          src="/static/images/touch-select-header.png"
          alt="許願道具"
          style={{ height: r(229), width: r(540), display: 'block' }}
        />
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          boxSizing: 'border-box',
          width: '100%',
          gap: r(24),
          padding: `0 ${r(60)}`,
        }}
      >
        {list.map((item) => {
          const selected = picked?.wish_digit === item.wish_digit
          return (
            <button
              key={item.wish_digit}
              type="button"
              onClick={() => setPicked(item)}
              style={{
                position: 'relative',
                overflow: 'hidden',
                padding: r(20),
                border: 'none',
                background: `url(${selected ? '/static/images/touch-select-item-a.png' : '/static/images/touch-select-item.png'}) center / 100% 100% no-repeat`,
                cursor: 'pointer',
              }}
            >
              <div style={{ position: 'relative', width: '100%', paddingBottom: '100%' }}>
                <img
                  src={item.icon}
                  alt=""
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>
            </button>
          )
        })}
      </div>
      <div style={{ padding: `${r(24)} 0` }}>
        <button
          type="button"
          onClick={() => {
            if (!picked) {
              onToast('請選擇道具')
              return
            }
            onSelect(picked)
          }}
          style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
        >
          <img
            src="/static/images/touch-select-button.png"
            alt="確定"
            style={{ height: r(88), width: r(319), display: 'block' }}
          />
        </button>
      </div>
    </div>
  )
}
