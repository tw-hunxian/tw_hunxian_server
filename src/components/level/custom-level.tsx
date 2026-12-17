'use client'

import type { CSSProperties } from 'react'
import type { BoxMode } from '@/types/home'
import { adjustColorLightness, getLevelConfig } from '@/config/level'

const r = (value: number) => `calc(${value} * var(--rpx))`

// 对齐 custom-level / child-level-limited：渐变字，汉字名缩小
export function CustomLevel({
  mode,
  level,
  size = 24,
}: {
  mode: BoxMode
  level: number
  size?: number
}) {
  const config = getLevelConfig(mode, level)
  if (!config) return null

  if (mode === 'LIMITED') {
    const theme = config.theme || '#000000'
    const isHan = /^[\u4E00-\u9FA5]+$/.test(config.name)
    const style: CSSProperties = {
      display: 'inline-block',
      width: 'fit-content',
      paddingRight: 2,
      fontStyle: 'italic',
      fontWeight: 900,
      lineHeight: 1,
      color: 'transparent',
      fontFamily: 'PingFang SC, PingFang TC, sans-serif',
      fontSize: typeof size === 'number' ? r(size) : size,
      backgroundImage: `linear-gradient(to bottom, ${adjustColorLightness(theme, 0.9)}, ${theme})`,
      backgroundClip: 'text',
      WebkitBackgroundClip: 'text',
      transform: isHan ? 'scale(0.8)' : undefined,
    }
    return <span style={style}>{config.name}</span>
  }

  // 其它玩法暂用切图
  return (
    <img
      src={config.icon}
      alt={config.name}
      style={{ height: r(size), width: 'auto', display: 'block' }}
    />
  )
}
