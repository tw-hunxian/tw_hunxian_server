import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getCreateRecord } from '@/lib/client/roll'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/roll/createRecord — 1:1 迁移自 RollController::createRecord
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const { searchParams } = new URL(request.url)
  const page = Number(searchParams.get('page') ?? 1)
  const pageSize = Number(searchParams.get('page_size') ?? 20)

  if (!Number.isInteger(page) || page < 1) return fail('頁碼格式有誤')
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 50) return fail('每頁數量格式有誤')

  try {
    const data = await getCreateRecord(uid, page, pageSize)
    return ok(data)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
