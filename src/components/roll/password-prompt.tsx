'use client'

import type { CSSProperties } from 'react'
import { useState } from 'react'

const r = (value: number) => `calc(${value} * var(--rpx))`

const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1000,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'rgba(0,0,0,0.45)',
  padding: r(48),
}

const panelStyle: CSSProperties = {
  width: '100%',
  maxWidth: 320,
  borderRadius: 12,
  background: '#fff',
  padding: r(32),
  boxSizing: 'border-box',
}

// 对齐旧版 message.prompt：請輸入參加密碼 / 6-30位
export function RollPasswordPrompt(props: {
  open: boolean
  onCancel: () => void
  onConfirm: (password: string) => void
}) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')

  if (!props.open) return null

  function handleConfirm() {
    if (!/^.{6,30}$/.test(value)) {
      setError('6-30位密碼')
      return
    }
    props.onConfirm(value)
    setValue('')
    setError('')
  }

  function handleCancel() {
    setValue('')
    setError('')
    props.onCancel()
  }

  return (
    <div style={overlayStyle} role="dialog" aria-modal="true">
      <div style={panelStyle}>
        <div style={{ fontSize: r(30), fontWeight: 600, textAlign: 'center', marginBottom: r(24) }}>
          請輸入參加密碼
        </div>
        <input
          type="text"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setError('')
          }}
          placeholder="請輸入密碼"
          style={{
            width: '100%',
            boxSizing: 'border-box',
            border: '1px solid #e5e5e5',
            borderRadius: 8,
            padding: `${r(16)} ${r(20)}`,
            fontSize: r(26),
            outline: 'none',
          }}
        />
        {error ? (
          <div style={{ marginTop: r(12), fontSize: r(22), color: '#e34d59' }}>{error}</div>
        ) : null}
        <div style={{ display: 'flex', gap: r(16), marginTop: r(32) }}>
          <button
            type="button"
            onClick={handleCancel}
            style={{
              flex: 1,
              height: r(72),
              borderRadius: 999,
              border: '1px solid #ddd',
              background: '#fff',
              fontSize: r(28),
              cursor: 'pointer',
            }}
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            style={{
              flex: 1,
              height: r(72),
              borderRadius: 999,
              border: 'none',
              background: '#4d80f0',
              color: '#fff',
              fontSize: r(28),
              cursor: 'pointer',
            }}
          >
            確定
          </button>
        </div>
      </div>
    </div>
  )
}
