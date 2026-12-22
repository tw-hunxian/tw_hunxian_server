'use client'

import type { CSSProperties } from 'react'
import { useEffect, useRef } from 'react'
import styles from './touch.module.css'

export function TouchSpecialAnimation({
  open,
  touchNum,
  onClose,
}: {
  open: boolean
  touchNum: number
  onClose: () => void
}) {
  const closedRef = useRef(false)

  useEffect(() => {
    if (!open) {
      closedRef.current = false
      return
    }
    closedRef.current = false
  }, [open])

  function finish() {
    if (closedRef.current) return
    closedRef.current = true
    const delay = touchNum === 0 ? 3000 : 1000
    window.setTimeout(() => onClose(), delay)
  }

  if (!open) return null

  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 980,
    background: 'rgba(0,0,0,0.55)',
  }

  return (
    <div style={overlay}>
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        {touchNum === 0 ? (
          <img
            src="/static/images/touch-txzz.png"
            alt=""
            onLoad={finish}
            style={{ position: 'absolute', bottom: 0, width: '100%', display: 'block' }}
          />
        ) : null}
        {touchNum === 1 ? (
          <img
            src="/static/images/touch-jlfs.webp"
            alt=""
            className={styles.webpAnimation}
            onAnimationEnd={finish}
            style={{
              position: 'absolute',
              top: '50%',
              width: '100%',
              display: 'block',
              transform: 'translateY(-50%)',
            }}
          />
        ) : null}
        {touchNum === 9 || touchNum === 10 ? (
          <img
            src="/static/images/touch-hybp.webp"
            alt=""
            className={styles.webpAnimation}
            onAnimationEnd={finish}
            style={{
              position: 'absolute',
              top: '50%',
              width: '100%',
              display: 'block',
              transform: 'translateY(-50%)',
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
