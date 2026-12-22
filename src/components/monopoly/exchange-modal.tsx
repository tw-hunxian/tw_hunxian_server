'use client'

import type { CSSProperties } from 'react'
import { useEffect, useRef, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (n: number) => `calc(${n} * var(--rpx))`
const POINTS_NAME = '積分'

type ExchangeModalProps = {
  open: boolean
  pointsNum: string
  exchangeRatio: string | number
  onClose: () => void
  onExchange: () => void
  onToast: (msg: string) => void
  onUnauthorized?: () => void
}

export function ExchangeModal({
  open,
  pointsNum,
  exchangeRatio,
  onClose,
  onExchange,
  onToast,
  onUnauthorized,
}: ExchangeModalProps) {
  const [inputValue, setInputValue] = useState('')
  const locking = useRef(false)

  useEffect(() => {
    if (open) setInputValue('')
  }, [open])

  if (!open) return null

  const num = Number(inputValue) || 0
  const ratio = Number(exchangeRatio) || 0
  const needPointsNum = num < 1 ? 0 : num * ratio
  const pointsLeft = Number(pointsNum) || 0

  async function handleExchange() {
    if (locking.current) return
    if (num < 1) {
      onToast('輸入數量不能小於1')
      return
    }
    if (needPointsNum > pointsLeft) {
      onToast(`${POINTS_NAME}不足`)
      return
    }
    const token = getStoredToken()
    if (!token) {
      onUnauthorized?.()
      return
    }
    locking.current = true
    onToast('兌換中...')
    try {
      const res = await fetch('/api/client/monopoly/exchangePoints', {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ num }),
      })
      const json = (await res.json()) as ApiResult<unknown>
      if (json.code === 400004) {
        onUnauthorized?.()
        return
      }
      if (json.code !== 0) {
        onToast(json.msg || '兌換失敗')
        return
      }
      onToast('兌換成功')
      onClose()
      setInputValue('')
      onExchange()
    }
    catch {
      onToast('系統繁忙,請稍後重試')
    }
    finally {
      locking.current = false
    }
  }

  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 980,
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
          position: 'relative',
          boxSizing: 'border-box',
          height: r(486),
          width: r(664),
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundImage: 'url(/static/images/monopoly-exchange-bg.png)',
          backgroundSize: '100% 100%',
          backgroundRepeat: 'no-repeat',
          paddingTop: r(44),
          paddingBottom: r(44),
          paddingLeft: r(20),
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: r(26),
            top: r(24),
            display: 'flex',
            alignItems: 'center',
            gap: r(10),
          }}
        >
          <img
            src="/static/images/monopoly-jl-3.png"
            alt=""
            style={{ width: r(50), height: r(50), objectFit: 'contain' }}
          />
          <span
            style={{
              fontFamily: 'var(--font-outfit)',
              fontSize: r(26),
              color: '#000',
              fontWeight: 700,
              transform: 'scaleY(1.25)',
              letterSpacing: '0.05em',
            }}
          >
            {pointsNum}
          </span>
        </div>

        <div
          style={{
            boxSizing: 'border-box',
            textAlign: 'center',
            fontSize: r(50),
            color: '#fff',
            fontWeight: 600,
            WebkitTextStroke: '4px #000',
            paintOrder: 'stroke fill',
          }}
        >
          {POINTS_NAME}兌換
        </div>

        <div style={{ boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: r(20) }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: r(6) }}>
            <span style={{ fontSize: r(36), fontWeight: 700 }}>數量：</span>
            <div
              style={{
                position: 'relative',
                height: r(64),
                width: r(420),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundImage: 'url(/static/images/monopoly-exchange-input.png)',
                backgroundSize: '100% 100%',
                backgroundRepeat: 'no-repeat',
              }}
            >
              <input
                value={inputValue}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d]/g, '')
                  setInputValue(v)
                }}
                inputMode="numeric"
                placeholder="輸入數量"
                style={{
                  width: '90%',
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: '#CF8E00',
                  fontSize: r(28),
                  textAlign: 'center',
                  fontFamily: 'var(--font-outfit)',
                }}
              />
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: r(6) }}>
            <span style={{ fontSize: r(36), fontWeight: 700 }}>所需{POINTS_NAME}：</span>
            <span
              style={{
                fontFamily: 'var(--font-outfit)',
                fontSize: r(26),
                color: needPointsNum > pointsLeft ? '#f00' : '#000',
                fontWeight: 700,
                transform: 'scaleY(1.25)',
                letterSpacing: '0.05em',
              }}
            >
              {needPointsNum}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => { void handleExchange() }}
          style={{
            appearance: 'none',
            border: 'none',
            background: 'transparent',
            padding: 0,
            cursor: 'pointer',
            position: 'relative',
            height: r(82),
            width: r(240),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundImage: 'url(/static/images/monopoly-exchange-btn.png)',
            backgroundSize: '100% 100%',
            backgroundRepeat: 'no-repeat',
            fontSize: r(36),
            fontWeight: 700,
            color: '#000',
          }}
        >
          兌換
        </button>
      </div>
    </div>
  )
}
