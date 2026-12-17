import 'server-only'
import { randomInt } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhBlacklist, mhUser } from '@/db/schema'

// 对应旧库 generateRandomCode 的默认字符集（大小写字母 + 数字）
const MIXED_CHARS = 'AaBbCcDdEeFfGgHhIiJjKkLlMmNnOoPpQqRrSsTtUuVvWwXxYyZz0123456789'
// 对应旧库 userInspectCode 使用的字符集（大写字母 + 数字）
const UPPER_DIGIT_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

export function generateRandomCode(length = 6, characters = MIXED_CHARS): string {
  let code = ''
  for (let i = 0; i < length; i++) {
    code += characters[randomInt(characters.length)]
  }
  return code
}

// 循环生成直到在库中不存在，保证 code / inviteCode 唯一（与旧库 userInspectCode 一致）
export async function inspectUniqueUserCode(field: 'code' | 'inviteCode', length = 6): Promise<string> {
  const column = field === 'code' ? mhUser.code : mhUser.inviteCode
  while (true) {
    const candidate = generateRandomCode(length, UPPER_DIGIT_CHARS)
    const [exists] = await db.select({ uid: mhUser.uid }).from(mhUser).where(eq(column, candidate)).limit(1)
    if (!exists) return candidate
  }
}

// 旧库 UserModel::getUserInfoByPhone：按手机号查用户
export async function findUserByPhone(phone: string) {
  const [row] = await db.select().from(mhUser).where(eq(mhUser.phone, phone)).limit(1)
  return row ?? null
}

// 旧库 UserService::validateBlacklist：命中黑名单返回 false
export async function isPhoneAllowed(phone: string): Promise<boolean> {
  // mh_blacklist 以 phone 为主键，只查命中与否即可
  const [hit] = await db.select({ phone: mhBlacklist.phone }).from(mhBlacklist).where(eq(mhBlacklist.phone, phone)).limit(1)
  return !hit
}
