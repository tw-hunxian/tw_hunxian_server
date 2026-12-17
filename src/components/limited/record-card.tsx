'use client'

import type { CSSProperties } from 'react'
import { CustomLevel } from '@/components/level/custom-level'
import { adjustColorLightness, getLevelConfig } from '@/config/level'

const r = (value: number) => `calc(${value} * var(--rpx))`

export type LimitedRecordCardData = {
  avatar: string
  cover_pic: string
  create_time: string
  goods_id: number
  level: number
  level_name: string
  limited_order_id: number
  name: string
  nickname: string
  sort_num: number
  badge_pic: string
}

// 对齐 limited/components/record.vue
export function LimitedRecordCard({ data }: { data: LimitedRecordCardData }) {
  const levelConfig = getLevelConfig('LIMITED', data.level ?? 0)
  const theme = levelConfig?.theme || '#000000'
  const hasBadge = Boolean(data.badge_pic)

  const linerStyle: CSSProperties = {
    position: 'relative',
    width: r(110),
    height: r(110),
    borderRadius: r(6),
    border: `2px solid ${theme}`,
    backgroundImage: `linear-gradient(to bottom, ${adjustColorLightness(theme, 0.6)}, ${theme} 50%, ${theme})`,
  }

  const nameColor = hasBadge ? '#fff' : '#000000'
  const nickColor = hasBadge ? '#fff' : '#7D7D7D'
  const timeColor = hasBadge ? '#fff' : '#47AFEC'

  return (
    <div style={{ position: 'relative', zIndex: 0, display: 'flex', gap: r(16), overflow: 'hidden', borderRadius: 8, padding: 4 }}>
      {hasBadge && (
        <img
          src={data.badge_pic}
          alt=""
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
      )}

      <div
        style={{
          position: 'relative',
          boxSizing: 'border-box',
          overflow: 'hidden',
          borderRadius: 8,
          background: '#fff',
          padding: 2,
          border: '2px solid #000',
          flexShrink: 0,
        }}
      >
        <div
          className="hx-limited-level-icon"
          style={{
            position: 'absolute',
            zIndex: 1,
            left: -1,
            top: -1,
            boxSizing: 'border-box',
            minWidth: '20%',
            borderBottomRightRadius: 16,
            background: '#000',
            padding: `${r(4)} ${r(10)} ${r(4)} ${r(6)}`,
            textAlign: 'center',
          }}
        >
          <CustomLevel mode="LIMITED" level={data.level} size={12} />
        </div>

        <div style={linerStyle}>
          <img
            src={data.cover_pic}
            alt={data.name}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </div>
      </div>

      <div
        style={{
          position: 'relative',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: `${r(20)} ${r(20)} ${r(20)} 0`,
          minWidth: 0,
        }}
      >
        <span
          style={{
            fontSize: r(22),
            fontWeight: 700,
            color: nameColor,
            ...(hasBadge
              ? { WebkitTextStroke: '1px #000', WebkitTextFillColor: nameColor, paintOrder: 'stroke fill' }
              : null),
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {data.name}
        </span>
        <span
          style={{
            fontSize: r(18),
            fontWeight: 700,
            color: nickColor,
            ...(hasBadge
              ? { WebkitTextStroke: '1px #000', WebkitTextFillColor: nickColor, paintOrder: 'stroke fill' }
              : null),
          }}
        >
          {data.nickname}
        </span>
        <span
          style={{
            fontSize: r(16),
            fontWeight: 700,
            color: timeColor,
            ...(hasBadge
              ? { WebkitTextStroke: '1px #000', WebkitTextFillColor: timeColor, paintOrder: 'stroke fill' }
              : null),
          }}
        >
          {data.create_time}
        </span>
      </div>
    </div>
  )
}
