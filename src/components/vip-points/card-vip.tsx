'use client'

import type { CSSProperties, ReactNode } from 'react'

const r = (value: number) => `calc(${value} * var(--rpx))`

export function CardVip({
  children,
  className,
  style,
}: {
  children?: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <div
      className={className}
      style={{
        position: 'relative',
        boxSizing: 'border-box',
        width: r(700),
        minHeight: r(295),
        paddingTop: r(62),
        paddingLeft: r(20),
        paddingRight: r(20),
        paddingBottom: r(20),
        ...style,
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          pointerEvents: 'none',
        }}
      >
        <img
          src="/static/images/vip-card-bg-header.png"
          alt=""
          style={{
            width: '100%',
            height: r(62),
            marginBottom: -1,
            display: 'block',
            objectFit: 'fill',
          }}
        />
        <div
          style={{
            flex: 1,
            borderBottomLeftRadius: 20,
            borderBottomRightRadius: 20,
            background: 'linear-gradient(to bottom, #ffeb57, #fff6b1)',
            borderLeft: '1.5px solid #232114',
            borderRight: '1.5px solid #232114',
            borderBottom: '1.5px solid #232114',
          }}
        />
      </div>
      <div style={{ position: 'relative' }}>{children}</div>
    </div>
  )
}
