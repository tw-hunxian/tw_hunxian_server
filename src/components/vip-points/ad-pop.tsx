'use client'

import type { CSSProperties } from 'react'
import { useEffect, useRef, useState } from 'react'

const r = (value: number) => `calc(${value} * var(--rpx))`

export type AdPopData = {
  type: number
  icon: string
  points: string
  status: number
  switch: string
  value: string
}

export function AdPop({
  open,
  data,
  onClose,
  onComplete,
}: {
  open: boolean
  data: AdPopData | null
  onClose: () => void
  onComplete: () => void
}) {
  const [second, setSecond] = useState(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const completedRef = useRef(false)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  function stopTimer() {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => {
    if (!open) {
      stopTimer()
      setSecond(0)
      completedRef.current = false
      return
    }
    completedRef.current = false
    setSecond(5)
    stopTimer()
    timerRef.current = setInterval(() => {
      setSecond((prev) => {
        const next = prev - 1
        if (next <= 0) {
          stopTimer()
          if (!completedRef.current) {
            completedRef.current = true
            onCompleteRef.current() // 倒计时结束才发 complete
          }
          return 0
        }
        return next
      })
    }, 1000)
    return () => stopTimer()
  }, [open])

  if (!open) return null

  const status = data?.status ?? 0
  // status===0 时倒计时未结束不可关；已完成可随时关
  function handleClose() {
    if (status === 0 && second > 0) return
    onClose()
  }

  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 980,
    background: 'rgba(0,0,0,0.85)',
    overflowY: 'auto',
  }

  return (
    <div style={overlay}>
      <div
        style={{
          position: 'fixed',
          right: 0,
          top: 0,
          zIndex: 1,
          height: r(90),
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            borderRadius: 999,
            background: 'rgba(255,255,255,0.2)',
            padding: `${r(10)} ${r(20)}`,
            fontSize: r(26),
            color: 'rgba(255,255,255,0.7)',
            fontWeight: 700,
          }}
        >
          {status === 0 ? `${second} 秒後完成任務` : '任務已完成'}
        </div>
        <button
          type="button"
          onClick={handleClose}
          style={{
            appearance: 'none',
            border: 'none',
            background: 'transparent',
            width: r(90),
            height: r(90),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: status === 0 && second > 0 ? 'default' : 'pointer',
            padding: 0,
            opacity: 0.7,
            color: '#fff',
            fontSize: 26,
            lineHeight: 1,
          }}
          aria-label="關閉"
        >
          ✕
        </button>
      </div>
      {data?.value ? (
        <img
          src={data.value}
          alt=""
          style={{ width: '100%', height: 'auto', display: 'block' }}
        />
      ) : null}
    </div>
  )
}
