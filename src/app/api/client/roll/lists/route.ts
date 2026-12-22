import { readBearerToken, USER_LOGIN_TOKEN_PREFIX } from '@/lib/client/auth'
import { getRollLists } from '@/lib/client/roll'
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

// GET /api/client/roll/lists — 1:1 迁移自 RollController::lists（免登录，有 token 时填 is_join）
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const page = Number(searchParams.get('page') ?? 1)
  const pageSize = Number(searchParams.get('page_size') ?? 20)
  const actionRaw = searchParams.get('action')
  const action = actionRaw == null || actionRaw === '' ? 0 : Number(actionRaw)
  const keyword = (searchParams.get('keyword') ?? '').trim()

  if (!Number.isInteger(page) || page < 1) return fail('頁碼格式有誤')
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 50) return fail('每頁數量格式有誤')
  if (!Number.isInteger(action) || action < 0 || action > 2) return fail('狀態參數有誤')

  const uid = await getOptionalUid(request)
  try {
    const data = await getRollLists(uid, page, pageSize, action, keyword)
    return ok(data)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
