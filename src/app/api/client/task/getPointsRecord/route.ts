import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getPointsRecord, TaskError } from '@/lib/client/task'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/task/getPointsRecord
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const sp = new URL(request.url).searchParams
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 100)

  if (!Number.isInteger(page) || page < 1) return fail('分頁參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 8 || pageSize > 100) return fail('分頁參數錯誤')

  try {
    return ok(await getPointsRecord(uid, page, pageSize))
  }
  catch (error) {
    if (error instanceof TaskError) return fail(error.message)
    console.error('[task/getPointsRecord]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
