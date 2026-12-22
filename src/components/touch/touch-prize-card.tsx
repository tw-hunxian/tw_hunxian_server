'use client'

import type { CSSProperties } from 'react'

const r = (value: number) => `calc(${value} * var(--rpx))`

export type TouchPrizeCardData = {
  name: string
  cover_pic: string
}

// 对齐旧 child-prize-touch：白壳 + 蓝灰图区 + 灰底信息带，无等级角标
export function TouchPrizeCard({
  data,
  showPrice = false,
  price,
  priceUnit = '水晶',
  style,
}: {
  data: TouchPrizeCardData
  showPrice?: boolean
  price?: number
  priceUnit?: string
  style?: CSSProperties
}) {
  return (
    <div style={{ position: 'relative', zIndex: 0, width: '100%', boxSizing: 'border-box', ...style }}>
      <div
        style={{
          borderRadius: 30,
          background: '#fff',
          overflow: 'hidden',
          width: '100%',
        }}
      >
        <div style={{ padding: 4 }}>
          <div
            style={{
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              background: '#3c4c6c',
              paddingTop: r(14),
            }}
          >
            <div
              style={{
                position: 'relative',
                zIndex: 0,
                width: '100%',
                overflow: 'hidden',
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                background: '#516894',
                paddingBottom: '100%',
              }}
            >
              <img
                src={data.cover_pic}
                alt=""
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  boxSizing: 'border-box',
                  width: '100%',
                  height: '100%',
                  padding: 4,
                  objectFit: 'cover',
                }}
              />
            </div>
          </div>
        </div>

        <div
          style={{
            borderBottomLeftRadius: 24,
            borderBottomRightRadius: 24,
            background: '#959eb7',
            paddingBottom: r(14),
          }}
        >
          <div
            style={{
              position: 'relative',
              boxSizing: 'border-box',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-evenly',
              borderBottomLeftRadius: 24,
              borderBottomRightRadius: 24,
              background: '#fff',
              padding: `${r(20)} ${r(26)} ${r(26)}`,
            }}
          >
            <div
              style={{
                fontSize: r(26),
                color: '#000',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                lineHeight: 1.2,
              }}
            >
              {data.name}
            </div>
            {showPrice && price != null ? (
              <div
                style={{
                  marginTop: r(10),
                  fontSize: r(18),
                  fontWeight: 600,
                  color: '#000',
                  lineHeight: 1,
                }}
              >
                {price}
                <span style={{ marginLeft: 2, fontSize: r(14) }}>{priceUnit}</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
