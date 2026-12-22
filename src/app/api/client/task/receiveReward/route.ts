import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { readJsonBody } from '@/lib/client/request-body'
import { receiveTaskReward, TaskError } from '@/lib/client/task'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/task/receiveReward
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
  const taskId = Number(body.task_id)
  if (!Number.isInteger(taskId) || taskId < 1) return fail('任務參數錯誤')

  try {
    await receiveTaskReward(uid, taskId)
    return ok(null)
  }
  catch (error) {
    if (error instanceof TaskError) return fail(error.message)
    console.error('[task/receiveReward]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
