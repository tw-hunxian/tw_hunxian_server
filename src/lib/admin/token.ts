import { createHash, randomBytes } from 'crypto'

// 对齐旧 generateUUID($adminId)：输出 UUID 形态字符串即可，不要求字节级一致
export function generateAdminToken(adminId: number): string {
  const contextHash = createHash('sha256').update(String(adminId)).digest('hex')
  const rand = randomBytes(8).toString('hex')
  const timeHex = Date.now().toString(16).padStart(12, '0').slice(-12)
  const raw = (timeHex + rand + contextHash.slice(0, 8)).slice(0, 32)
  return [
    raw.slice(0, 8),
    raw.slice(8, 12),
    `1${raw.slice(13, 16)}`,
    raw.slice(16, 20),
    raw.slice(20, 32),
  ].join('-')
}
