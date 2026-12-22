import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { readJsonBody } from '@/lib/client/request-body'
import { receiveNewWelfare, TaskError } from '@/lib/client/task'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/task/receiveNewWelfare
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
  const sourceId = Number(body.source_id)
  if (![0, 1].includes(sourceId)) return fail('來源參數錯誤')

  try {
    await receiveNewWelfare(uid, sourceId)
    return ok(null)
  }
  catch (error) {
    if (error instanceof TaskError) return fail(error.message)
    console.error('[task/receiveNewWelfare]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
