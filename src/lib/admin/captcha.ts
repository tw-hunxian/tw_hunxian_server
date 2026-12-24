import { randomUUID, randomInt } from 'crypto'
import { getRedis, buildRedisKey } from '@/lib/common/redis'
import { ADMIN_CAPTCHA_PREFIX, ADMIN_CAPTCHA_TTL } from '@/lib/admin/redis-keys'

export type CaptchaPayload = {
  sensitive: boolean
  key: string
  img: string // data:image/svg+xml;base64,...
}

// 对齐旧 mews/captcha default：5 位、120×36；不依赖外部字体文件（避免 Next 打包路径 ENOENT）
const CHARS = '2346789abcdefghjmnqrtuxyzABCDEFGHJMNPQRTUXYZ'

function randomText(length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) {
    out += CHARS[randomInt(CHARS.length)]
  }
  return out
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function buildCaptchaSvg(text: string, width = 120, height = 36): string {
  const colors = ['#2c3e50', '#c0392b', '#16a085', '#8e44ad', '#303f9f', '#f57c00', '#795548']
  const noise: string[] = []
  for (let i = 0; i < 4; i++) {
    const c = colors[randomInt(colors.length)]
    noise.push(
      `<line x1="${randomInt(width)}" y1="${randomInt(height)}" x2="${randomInt(width)}" y2="${randomInt(height)}" stroke="${c}" stroke-width="1" opacity="0.55"/>`,
    )
  }
  for (let i = 0; i < 18; i++) {
    const c = colors[randomInt(colors.length)]
    noise.push(
      `<circle cx="${randomInt(width)}" cy="${randomInt(height)}" r="1" fill="${c}" opacity="0.45"/>`,
    )
  }

  const chars = text.split('')
  const step = width / (chars.length + 1)
  const letters = chars
    .map((ch, i) => {
      const x = Math.round(step * (i + 1))
      const y = 22 + randomInt(7)
      const rotate = randomInt(21) - 10
      const color = colors[randomInt(colors.length)]
      return `<text x="${x}" y="${y}" fill="${color}" font-size="20" font-family="Arial, Helvetica, sans-serif" font-weight="700" text-anchor="middle" transform="rotate(${rotate} ${x} ${y})">${escapeXml(ch)}</text>`
    })
    .join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#ffffff"/>
  ${noise.join('\n  ')}
  ${letters}
</svg>`
}

async function ensureRedis() {
  const redis = getRedis()
  if (redis.status === 'wait') {
    await redis.connect().catch(() => undefined)
  }
  return redis
}

export async function createAdminCaptcha(): Promise<CaptchaPayload> {
  const text = randomText(5)
  const key = randomUUID().replace(/-/g, '')
  const redis = await ensureRedis()
  await redis.set(buildRedisKey(`${ADMIN_CAPTCHA_PREFIX}${key}`), text.toLowerCase(), 'EX', ADMIN_CAPTCHA_TTL)
  const svg = buildCaptchaSvg(text)
  const img = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  return { sensitive: false, key, img }
}

export async function verifyAdminCaptcha(captcha: string, key: string): Promise<boolean> {
  // 对齐旧逻辑：captcha != abcd@ && key != abcd@ 才校验；任一为 abcd@ 则绕过
  if (captcha === 'abcd@' || key === 'abcd@') return true

  const redis = await ensureRedis()
  const cacheKey = buildRedisKey(`${ADMIN_CAPTCHA_PREFIX}${key}`)
  const stored = await redis.get(cacheKey)
  await redis.del(cacheKey) // 一次性
  if (!stored) return false
  return stored.toLowerCase() === captcha.toLowerCase()
}
