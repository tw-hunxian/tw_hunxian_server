'use client'

import type { CSSProperties } from 'react'

const r = (value: number) => `calc(${value} * var(--rpx))`

export type LimitedBoxListItem = {
  limited_box_id: number
  box_num: number
  cover_pic: string
  stock: number
  total_num: number
  is_finish: number
}

export function ChangeBoxModal({
  open,
  boxes,
  currentBoxId,
  onClose,
  onSelect,
}: {
  open: boolean
  boxes: LimitedBoxListItem[]
  currentBoxId: number
  onClose: () => void
  onSelect: (limitedBoxId: number) => void
}) {
  if (!open) return null

  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 900,
    background: 'rgba(0,0,0,0.45)',
    display: 'flex',
    alignItems: 'flex-end',
  }
  const panel: CSSProperties = {
    width: '100%',
    maxHeight: '70vh',
    background: '#F9F9EF',
    borderTopLeftRadius: r(24),
    borderTopRightRadius: r(24),
    overflow: 'hidden',
  }

  return (
    <div style={overlay} onClick={onClose}>
      <div style={panel} onClick={e => e.stopPropagation()}>
        <div style={{ padding: r(24), fontSize: r(24), fontWeight: 700 }}>換箱</div>
        <div style={{ height: '50vh', overflowY: 'auto', padding: `0 ${r(24)} ${r(24)}` }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: r(16),
            }}
          >
            {boxes.map(item => (
              <button
                key={item.limited_box_id}
                type="button"
                onClick={() => onSelect(item.limited_box_id)}
                style={{
                  appearance: 'none',
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  cursor: 'pointer',
                  opacity: item.is_finish === 1 ? 0.5 : 1,
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    paddingBottom: '100%',
                    borderRadius: 8,
                    overflow: 'hidden',
                    background: '#fff',
                    boxShadow: '1px 1px 5px rgba(0,0,0,0.1)',
                  }}
                >
                  <img
                    src={item.cover_pic}
                    alt=""
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  {currentBoxId === item.limited_box_id && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'rgba(0,0,0,0.45)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span
                        style={{
                          width: r(26),
                          height: r(26),
                          borderRadius: '50%',
                          background: '#ffe809',
                          color: '#fff',
                          fontSize: r(16),
                          fontWeight: 700,
                          lineHeight: r(26),
                          textAlign: 'center',
                        }}
                      >
                        ✓
                      </span>
                    </div>
                  )}
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: 0,
                      background: 'rgba(0,2,0,0.5)',
                      color: '#fff',
                      fontSize: r(18),
                      fontWeight: 700,
                      textAlign: 'center',
                      padding: '2px 0',
                    }}
                  >
                    {item.stock}
                    {' '}
                    /
                    {' '}
                    {item.total_num}
                  </div>
                </div>
                <div style={{ marginTop: r(10), textAlign: 'center', fontSize: r(18), color: '#7D7D7D' }}>
                  第
                  {item.box_num}
                  箱
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
