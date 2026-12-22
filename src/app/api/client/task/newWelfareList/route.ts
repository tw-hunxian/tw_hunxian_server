import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { listNewWelfare, TaskError } from '@/lib/client/task'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/task/newWelfareList
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  try {
    return ok(await listNewWelfare(uid))
  }
  catch (error) {
    if (error instanceof TaskError) return fail(error.message)
    console.error('[task/newWelfareList]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
