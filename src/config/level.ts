import type { BoxMode } from '@/types/home'

export interface LevelConfig {
  name: string
  level: number
  icon: string
  theme: string
}

type GameModeLevels = {
  [key in BoxMode]?: LevelConfig[]
}

// 对齐 tw_user_frontend/src/config/level.ts
export const GAME_LEVELS: GameModeLevels = {
  BOUNDLESS: [
    { level: 1, name: '普通款', icon: '/static/level/level_QT.png', theme: '#d3d3d3' },
    { level: 2, name: '隱藏款', icon: '/static/level/level_BY.png', theme: '#ff77b6' },
    { level: 3, name: '黃金款', icon: '/static/level/level_HJ.png', theme: '#ffda44' },
    { level: 4, name: '鑽石款', icon: '/static/level/level_ZS.png', theme: '#3ae8f1' },
    { level: 5, name: '歐皇款', icon: '/static/level/level_SS.png', theme: '#d18cff' },
    { level: 6, name: '超神款', icon: '/static/level/level_CS.png', theme: '#ff9019' },
    { level: 7, name: '通關賞', icon: '/static/level/level_TG.png', theme: '#ffb906' },
  ],
  LIMITED: [
    { level: 1, name: 'L', icon: '/static/level/level_L.png', theme: '#607d8b' },
    { level: 2, name: 'K', icon: '/static/level/level_K.png', theme: '#607d8b' },
    { level: 3, name: 'J', icon: '/static/level/level_J.png', theme: '#cddc39' },
    { level: 4, name: 'I', icon: '/static/level/level_I.png', theme: '#8bc34a' },
    { level: 5, name: 'H', icon: '/static/level/level_H.png', theme: '#6f8bfe' },
    { level: 6, name: 'G', icon: '/static/level/level_G.png', theme: '#5ab9e1' },
    { level: 7, name: 'F', icon: '/static/level/level_F.png', theme: '#38f2e6' },
    { level: 8, name: 'E', icon: '/static/level/level_E.png', theme: '#ffaf56' },
    { level: 9, name: 'D', icon: '/static/level/level_D.png', theme: '#9f72ef' },
    { level: 10, name: 'C', icon: '/static/level/level_C.png', theme: '#e6f44c' },
    { level: 11, name: 'B', icon: '/static/level/level_B.png', theme: '#ffeb59' },
    { level: 12, name: 'A', icon: '/static/level/level_A.png', theme: '#b2b2b2' },
    { level: 13, name: 'First', icon: '/static/level/level_First.png', theme: '#ff77b6' },
    { level: 14, name: 'Last', icon: '/static/level/level_Last.png', theme: '#ff77b6' },
    { level: 15, name: '壓箱', icon: '/static/level/level_ZZ.png', theme: '#ff77b6' },
    { level: 16, name: '全局', icon: '/static/level/level_QJ.png', theme: '#ff77b6' },
    { level: 17, name: 'SP', icon: '/static/level/level_SP.png', theme: '#ff77b6' },
  ],
}

const NORMAL_LEVEL_MODES = ['BOUNDLESS', 'STAGES', 'CASING', 'KING'] as const // KING 与旧版一样走 BOUNDLESS 等级主题

export function getLevelConfig(
  gameMode: BoxMode,
  level: number | string,
): LevelConfig | undefined {
  const actualMode = NORMAL_LEVEL_MODES.includes(gameMode as (typeof NORMAL_LEVEL_MODES)[number])
    ? 'BOUNDLESS'
    : gameMode
  const levels = GAME_LEVELS[actualMode]
  const levelNumber = typeof level === 'string' ? Number.parseInt(level, 10) : level
  return levels?.find(item => item.level === levelNumber)
}

/** hex 变浅：lightness 0 原色，1 白色；对齐旧 adjustColorLightness */
export function adjustColorLightness(color: string, lightness: number): string {
  if (!color.startsWith('#')) return color
  const clamped = Math.min(1, Math.max(0, lightness))
  const hex = color.slice(1)
  let r: number
  let g: number
  let b: number
  if (hex.length === 3) {
    r = Number.parseInt(hex[0]! + hex[0], 16)
    g = Number.parseInt(hex[1]! + hex[1], 16)
    b = Number.parseInt(hex[2]! + hex[2], 16)
  }
  else if (hex.length === 6) {
    r = Number.parseInt(hex.slice(0, 2), 16)
    g = Number.parseInt(hex.slice(2, 4), 16)
    b = Number.parseInt(hex.slice(4, 6), 16)
  }
  else {
    return color
  }
  const toHex = (n: number) => n.toString(16).padStart(2, '0')
  return `#${toHex(Math.round(r + (255 - r) * clamped))}${toHex(Math.round(g + (255 - g) * clamped))}${toHex(Math.round(b + (255 - b) * clamped))}`
}
