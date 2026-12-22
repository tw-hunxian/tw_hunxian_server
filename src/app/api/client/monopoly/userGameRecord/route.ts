import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { MonopolyError, userGameRecord } from '@/lib/client/monopoly'
import { readJsonBody } from '@/lib/client/request-body'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/monopoly/userGameRecord
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const body = await readJsonBody(request)
  const monopolyId = Number(body.monopoly_id)
  const page = Number(body.page ?? 1)
  const pageSize = Number(body.page_size ?? 10)
  if (!Number.isInteger(monopolyId) || monopolyId < 1) return fail('活動參數錯誤')
  if (!Number.isInteger(page) || page < 1) return fail('分頁參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 50) return fail('分頁參數錯誤')

  try {
    const list = await userGameRecord(uid, monopolyId, page, pageSize)
    return ok(list)
  }
  catch (error) {
    if (error instanceof MonopolyError) {
      console.error('[monopoly/userGameRecord]', error.message)
      return fail(error.message)
    }
    console.error('[monopoly/userGameRecord]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
