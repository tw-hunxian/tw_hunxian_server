import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { readBearerToken, USER_LOGIN_TOKEN_PREFIX } from '@/lib/client/auth'
import { searchInPlayModes } from '@/lib/client/index-search'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

async function getOptionalUid(request: Request): Promise<number> {
  const token = readBearerToken(request)
  if (!token) return 0
  try {
    const raw = await getRedis().get(buildRedisKey(USER_LOGIN_TOKEN_PREFIX + token))
    return Number(raw ?? 0) || 0
  }
  catch {
    return 0
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const page = Number(params.get('page') ?? 1)
  const pageSize = Number(params.get('page_size') ?? 20)
  const channel = Number(params.get('channel') ?? 31)
  const name = (params.get('name') ?? '').trim()

  if (!Number.isInteger(page) || page < 1) return fail('頁碼參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) return fail('每頁條數參數錯誤')
  if (!Number.isInteger(channel) || channel < 0) return fail('渠道參數錯誤')
  if (!name) return fail('請輸入搜尋關鍵字')

  let vipLevel = 0
  const uid = await getOptionalUid(request)
  if (uid > 0) {
    const [user] = await db.select({ vipLevel: mhUser.vipLevel }).from(mhUser).where(eq(mhUser.uid, uid)).limit(1)
    vipLevel = user?.vipLevel ?? 0
  }

  const result = await searchInPlayModes(page, pageSize, channel, vipLevel, name)
  return ok(result)
}
