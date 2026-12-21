'use client'

import type { CSSProperties } from 'react'
import type { BoxMode } from '@/types/home'
import { adjustColorLightness, getLevelConfig } from '@/config/level'

const BOUNDLESS_TEXT_MODES: BoxMode[] = ['BOUNDLESS', 'STAGES', 'CASING', 'KING']

// 对齐旧 addUnit：数字 → px；`26rpx` 在浏览器无效，转 calc(N * var(--rpx))
function resolveSize(size: number | string): string {
  if (typeof size === 'number') return `${size}px`
  const raw = String(size).trim()
  const rpx = /^(\d+(?:\.\d+)?)rpx$/i.exec(raw)
  if (rpx) return `calc(${rpx[1]} * var(--rpx))`
  if (!Number.isNaN(Number(raw))) return `${raw}px`
  return raw
}

// 对齐 custom-level + child-level-boundless / child-level-limited
export function CustomLevel({
  mode,
  level,
  size = 24,
}: {
  mode: BoxMode
  level: number
  size?: number | string
}) {
  const config = getLevelConfig(mode, level)
  if (!config) return null

  const fontSize = resolveSize(size)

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
      WebkitTextFillColor: 'transparent',
      fontFamily: 'PingFang SC, PingFang TC, sans-serif',
      fontSize,
      backgroundImage: `linear-gradient(to bottom, ${adjustColorLightness(theme, 0.9)}, ${theme})`,
      backgroundClip: 'text',
      WebkitBackgroundClip: 'text',
      transform: isHan ? 'scale(0.8)' : undefined,
    }
    return <span style={style}>{config.name}</span>
  }

  // 对齐 child-level-boundless：.t-stroke 描边底字 + .level-boundless 斜条渐变字
  if (BOUNDLESS_TEXT_MODES.includes(mode)) {
    const theme = config.theme || '#000000'
    // 外层必须同步字号和 line-height:1，否则继承页面 16px 行高，盒子被撑高、字相对概率下移
    const wrapStyle: CSSProperties = {
      position: 'relative',
      zIndex: 0,
      display: 'inline-block',
      width: 'fit-content',
      overflow: 'visible',
      verticalAlign: 'top',
      fontSize,
      fontWeight: 900,
      lineHeight: 1,
    }
    // 对齐旧 .t-stroke z-index:-1：黑底上描边弱化，截图里「普通款」偏浅填色观感
    const strokeStyle: CSSProperties = {
      position: 'absolute',
      top: '50%',
      left: '50%',
      zIndex: -1,
      fontWeight: 900,
      lineHeight: 1,
      color: '#000',
      whiteSpace: 'nowrap',
      fontSize,
      transform: 'translate(-50%, -50%)',
      WebkitTextStroke: '2px #000',
      pointerEvents: 'none',
    }
    const textStyle: CSSProperties = {
      position: 'relative',
      display: 'block',
      fontWeight: 900,
      lineHeight: 1,
      color: 'transparent',
      WebkitTextFillColor: 'transparent',
      whiteSpace: 'nowrap',
      fontSize,
      backgroundImage: `repeating-linear-gradient(110deg, #ffffff 0%, #ffffff 25%, ${theme} 25%, ${theme} 50%)`,
      backgroundClip: 'text',
      WebkitBackgroundClip: 'text',
    }
    return (
      <span style={wrapStyle}>
        <span style={strokeStyle} aria-hidden>{config.name}</span>
        <span style={textStyle}>{config.name}</span>
      </span>
    )
  }

  return null
}
