'use client'

import type { CSSProperties } from 'react'
import { adjustColorLightness, getLevelConfig } from '@/config/level'

const r = (value: number) => `calc(${value} * var(--rpx))`

export type KingRecordCardData = {
  cover_pic: string
  create_time: string
  name: string
  nickname: string
  level: number
  badge_pic?: string
  prev_interval: number
  last_interval: number
}

// 对齐 pagesA/pages/king/components/record.vue
export function KingRecordCard({ data, isFirst }: { data: KingRecordCardData, isFirst: boolean }) {
  const levelConfig = getLevelConfig('BOUNDLESS', data.level ?? 0)
  const theme = levelConfig?.theme || '#000000'
  const hasBadge = Boolean(data.badge_pic)

  const rootStyle: CSSProperties = {
    backgroundImage: `linear-gradient(to bottom, ${theme}, ${adjustColorLightness(theme, 0.9)})`,
  }

  const textColor = hasBadge ? '#fff' : '#000'
  // 有底图时描边，对齐旧 custom-text-stroke
  const strokeStyle: CSSProperties | null = hasBadge
    ? { WebkitTextStroke: '1px #000', WebkitTextFillColor: textColor, paintOrder: 'stroke fill' }
    : null

  return (
    <div>
      <div style={{ marginBottom: r(4), width: 'fit-content', display: 'flex', fontSize: r(20), fontWeight: 600 }}>
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            borderBottomRightRadius: 9999,
            background: '#000',
            padding: `${r(4)} ${r(20)} ${r(4)} ${r(10)}`,
            color: '#fff',
            whiteSpace: 'nowrap',
          }}
        >
          {`#${data.prev_interval}`}
        </div>
        {isFirst && (
          <div
            style={{
              // 旧版只圆右上/右下，左侧直角叠进 # 徽标
              borderTopRightRadius: 9999,
              borderBottomRightRadius: 9999,
              padding: `${r(4)} ${r(20)} ${r(4)} ${r(40)}`,
              marginLeft: r(-30),
              color: '#000',
              backgroundColor: theme,
              whiteSpace: 'nowrap',
            }}
          >
            {`距本次中賞已過 ${data.last_interval} 發`}
          </div>
        )}
      </div>

      <div
        style={{
          position: 'relative',
          zIndex: 0,
          display: 'flex',
          gap: r(16),
          overflow: 'hidden',
          borderRadius: 8,
          padding: r(6),
        }}
      >
        {hasBadge && (
          <img
            src={data.badge_pic}
            alt=""
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
        )}

        <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 8, flexShrink: 0 }}>
          <div
            style={{
              position: 'relative',
              boxSizing: 'border-box',
              width: r(110),
              height: r(110),
              borderRadius: 8,
              padding: r(8),
              background: hasBadge ? '#fff' : undefined,
              ...rootStyle,
            }}
          >
            <img
              src={data.cover_pic}
              alt={data.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          </div>
        </div>

        <div
          style={{
            position: 'relative',
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: r(20),
            padding: `${r(10)} ${r(20)} ${r(10)} 0`,
            minWidth: 0,
          }}
        >
          <div
            style={{
              flex: 1,
              fontSize: r(22),
              fontWeight: 700,
              color: textColor,
              overflow: 'hidden',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              ...strokeStyle,
            }}
          >
            {data.name}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: r(6), flexShrink: 0 }}>
            <div style={{ fontSize: r(18), color: textColor, ...strokeStyle }}>{data.nickname}</div>
            <div style={{ fontSize: r(16), color: textColor, whiteSpace: 'nowrap', ...strokeStyle }}>{data.create_time}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
