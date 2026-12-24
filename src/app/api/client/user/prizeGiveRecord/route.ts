import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getPrizeGiveRecord, type PrizeGiveAction } from '@/lib/client/prize-give-record'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/user/prizeGiveRecord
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
  const actionRaw = String(searchParams.get('action') ?? 'give')
  if (!Number.isInteger(page) || page < 1) return fail('頁碼錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 50) return fail('每頁數量錯誤')
  if (actionRaw !== 'give' && actionRaw !== 'receive') return fail('操作類型錯誤')
  const action = actionRaw as PrizeGiveAction

  try {
    const data = await getPrizeGiveRecord(uid, page, pageSize, action)
    return ok(data)
  }
  catch (error) {
    console.error('[user/prizeGiveRecord]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
