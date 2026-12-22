'use client'

import type { CSSProperties } from 'react'

const r = (value: number) => `calc(${value} * var(--rpx))`
const UNIT = '水晶'

export type CouponCardData = {
  attr_type: number // 1满减 2打折
  attr_value: number
  expire_time: number // 秒级时间戳，0 永久
  min_price: number
  name: string
  status: number // 0未使用 1已使用 2已过期
}

function formatExpireUnix(sec: number): string {
  if (!sec) return ''
  const d = new Date(sec * 1000)
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00'
  const h = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')} ${h}:${get('minute')}:${get('second')}`
}

export function CardCoupon({
  data,
  showUse = true,
  className,
  onClick,
}: {
  data: CouponCardData
  showUse?: boolean
  className?: string
  onClick?: () => void
}) {
  const usedOrExpired = data.status === 1 || data.status === 2

  const root: CSSProperties = {
    position: 'relative',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    backgroundImage: 'url(/static/images/coupon-item-bg.png)',
    backgroundRepeat: 'no-repeat',
    backgroundSize: '100% 100%',
    cursor: onClick ? 'pointer' : undefined,
  }

  return (
    <div className={className} style={root} onClick={onClick} role={onClick ? 'button' : undefined}>
      {usedOrExpired ? (
        <div
          style={{
            position: 'absolute',
            top: '55%',
            left: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: r(120),
            height: r(120),
            border: '2px solid #000',
            borderRadius: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1,
          }}
        >
          <div
            aria-hidden
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              width: r(90),
              height: r(90),
              border: '1px solid #424242',
              borderRadius: '50%',
              transform: 'translate(-50%, -50%)',
            }}
          />
          <div
            style={{
              padding: `${r(4)} 0`,
              fontSize: r(20),
              fontWeight: 600,
              color: '#444',
              borderTop: '1px solid #424242',
              borderBottom: '1px solid #424242',
              transform: 'rotate(20deg)',
            }}
          >
            {data.status === 1 ? '已使用' : '已過期'}
          </div>
        </div>
      ) : null}

      <div style={{ position: 'relative', width: '100%', paddingBottom: '100%' }}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: r(200),
              padding: `${r(60)} 0 ${r(22)}`,
            }}
          >
            {data.attr_type === 1 ? (
              <div style={{ display: 'flex', alignItems: 'baseline' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-outfit)',
                    fontSize: r(90),
                    fontWeight: 600,
                    color: '#000',
                    lineHeight: 1,
                  }}
                >
                  {data.attr_value}
                </span>
                <span style={{ marginLeft: r(5), fontSize: r(30), fontWeight: 600, color: '#000' }}>
                  {UNIT}
                </span>
              </div>
            ) : null}
            {data.attr_type === 2 ? (
              <div style={{ display: 'flex', alignItems: 'baseline' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-outfit)',
                    fontSize: r(90),
                    fontWeight: 600,
                    color: '#000',
                    lineHeight: 1,
                  }}
                >
                  {data.attr_value}
                </span>
                <span style={{ marginLeft: r(5), fontSize: r(30), fontWeight: 600, color: '#000' }}>
                  折
                </span>
              </div>
            ) : null}
          </div>

          <div
            style={{
              fontFamily: 'var(--font-outfit)',
              fontSize: r(30),
              fontWeight: 600,
              lineHeight: 1,
              textAlign: 'center',
            }}
          >
            {`满${data.min_price}可用`}
          </div>

          <div
            style={{
              margin: `${r(23)} auto`,
              height: r(60),
              width: r(229),
            }}
          >
            {data.status === 0 && showUse ? (
              <img
                src="/static/images/coupon-play.png"
                alt="去使用"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            ) : null}
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: r(95),
          marginTop: r(16),
          fontSize: r(20),
          fontWeight: 400,
          color: '#000',
        }}
      >
        {data.expire_time ? `有效期至 ${formatExpireUnix(data.expire_time)}` : null}
      </div>
    </div>
  )
}
