'use client'

import type { CSSProperties } from 'react'
import { CustomLevel } from '@/components/level/custom-level'
import { adjustColorLightness, getLevelConfig } from '@/config/level'

const r = (value: number) => `calc(${value} * var(--rpx))`

export type LimitedPrizeCardData = {
  name: string
  cover_pic: string
  level: number
  stock?: number
  num?: number
  probability?: number
  price?: number | string
  is_presale?: number
  goods_type?: number
}

// 对齐 child-prize-limited.vue 盘版结构
export function LimitedPrizeCard({
  data,
  showStock = true,
  showPrice = true,
  showSellout = true,
  unit = '水晶',
  levelSize = 12, // 对齐旧 card-prize 默认 levelSize: 12 → 12px
}: {
  data: LimitedPrizeCardData
  showStock?: boolean
  showPrice?: boolean
  showSellout?: boolean
  unit?: string
  levelSize?: number
}) {
  const levelConfig = getLevelConfig('LIMITED', data.level ?? 0)
  const theme = levelConfig?.theme || '#000000'
  const soldOut = Number(data.stock) === 0

  const linerStyle: CSSProperties = {
    position: 'relative',
    borderBottomLeftRadius: r(30),
    borderBottomRightRadius: r(30),
    borderTopLeftRadius: r(16),
    borderTopRightRadius: r(16),
    border: `2px solid ${theme}`,
    backgroundImage: `linear-gradient(to bottom, ${adjustColorLightness(theme, 0.6)}, ${theme} 50%, ${theme})`,
  }

  return (
    <div style={{ position: 'relative', zIndex: 0 }}>
      <img
        src="/static/images/limited-item-t.png"
        alt=""
        style={{
          position: 'absolute',
          left: '50%',
          top: r(-13),
          width: '30%',
          height: r(14),
          transform: 'translateX(-50%)',
          zIndex: 2,
        }}
      />

      <div
        style={{
          position: 'relative',
          boxSizing: 'border-box',
          overflow: 'hidden',
          borderRadius: r(24),
          background: '#fff',
          padding: r(4),
          border: '3px solid #000',
        }}
      >
        {/* 等级角标 */}
        <div
          className="hx-limited-level-icon"
          style={{
            position: 'absolute',
            zIndex: 1,
            left: -1,
            top: -1,
            boxSizing: 'border-box',
            display: 'flex',
            justifyContent: 'center',
            borderBottomRightRadius: 16,
            background: '#000',
            padding: `${r(4)} ${r(10)} ${r(4)} ${r(8)}`,
          }}
        >
          <CustomLevel mode="LIMITED" level={data.level} size={levelSize} />
        </div>

        {data.is_presale === 1 && (
          <img
            src="/static/images/presale.png"
            alt="預售"
            style={{ position: 'absolute', right: r(4), top: r(4), zIndex: 1, width: '27%' }}
          />
        )}

        <div style={{ position: 'relative' }}>
          <div style={linerStyle}>
            <div style={{ boxSizing: 'border-box', padding: `${r(10)} ${r(10)} 0`, marginBottom: r(-10) }}>
              <div
                style={{
                  position: 'relative',
                  zIndex: 0,
                  width: '100%',
                  paddingBottom: '100%',
                  overflow: 'hidden',
                  borderRadius: r(12),
                }}
              >
                <img
                  src={data.cover_pic}
                  alt={data.name}
                  style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                />
                {showStock && (
                  <div
                    style={{
                      position: 'absolute',
                      right: 0,
                      bottom: 0,
                      width: 'fit-content',
                      borderRadius: 999,
                      background: 'rgba(0,0,0,0.5)',
                      padding: `1px ${r(10)}`,
                      fontSize: r(16),
                      color: '#fff',
                      fontWeight: 700,
                    }}
                  >
                    {data.stock ?? 0}
                    {' '}
                    /
                    {' '}
                    {data.num ?? 0}
                  </div>
                )}
              </div>
            </div>
            <div style={{ paddingBottom: '60%' }} />
          </div>

          {/* 名称 + 价格底条 */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              width: '100%',
              overflow: 'hidden',
              borderBottomLeftRadius: r(16),
              borderBottomRightRadius: r(16),
            }}
          >
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <img
                src="/static/images/limited-item-bottom-t.png"
                alt=""
                style={{ width: '100%', height: 'auto', display: 'block' }}
              />
              <div
                style={{
                  position: 'absolute',
                  marginTop: '8%',
                  boxSizing: 'border-box',
                  width: '100%',
                  padding: `0 ${r(10)}`,
                  textAlign: 'center',
                  fontSize: r(20),
                  color: '#fff',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {data.name}
              </div>
            </div>
            <div
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: -1,
              }}
            >
              <img
                src="/static/images/limited-item-bottom-b.png"
                alt=""
                style={{ width: '100%', height: 'auto', display: 'block' }}
              />
              <div style={{ position: 'absolute', marginTop: '4%', textAlign: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', fontWeight: 600 }}>
                  {showPrice && data.price !== undefined && data.price !== '' && data.price !== null
                    ? (
                        <>
                          <span style={{ textAlign: 'center', fontSize: r(26), color: '#000' }}>
                            {data.price}
                          </span>
                          <span style={{ margin: `0 ${r(2)}`, fontSize: r(19) }}>{unit}</span>
                        </>
                      )
                    : (
                        <span style={{ textAlign: 'center', fontSize: r(26), color: '#000', opacity: 0 }}>--</span>
                      )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {soldOut && showSellout && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(0,0,0,0.5)',
            }}
          >
            <img
              src="/static/images/sellout.png"
              alt="售罄"
              style={{ width: r(128), height: r(128), objectFit: 'contain' }}
            />
          </div>
        )}
      </div>

      <style>
        {`
          .hx-limited-level-icon::before {
            position: absolute;
            top: 0;
            right: calc(-10 * var(--rpx));
            width: calc(10 * var(--rpx));
            height: calc(10 * var(--rpx));
            content: '';
            background: radial-gradient(circle at 100% 100%, transparent calc(10 * var(--rpx)), #000 0) top left 100% no-repeat;
          }
          .hx-limited-level-icon::after {
            position: absolute;
            bottom: calc(-10 * var(--rpx));
            left: 0;
            width: calc(10 * var(--rpx));
            height: calc(10 * var(--rpx));
            content: '';
            background: radial-gradient(circle at 100% 100%, transparent calc(10 * var(--rpx)), #000 0) top left 100% no-repeat;
          }
        `}
      </style>
    </div>
  )
}
