import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { listTasks, TaskError } from '@/lib/client/task'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/task/lists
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
  const taskCategory = Number(sp.get('task_category') ?? 0)
  const taskType = Number(sp.get('task_type') ?? 0)

  if (!Number.isInteger(page) || page < 1) return fail('分頁參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 8 || pageSize > 100) return fail('分頁參數錯誤')
  if (![1, 2].includes(taskCategory)) return fail('任務類別參數錯誤')
  if (![1, 2].includes(taskType)) return fail('任務類型參數錯誤')

  try {
    return ok(await listTasks({ uid, taskCategory, taskType, page, pageSize }))
  }
  catch (error) {
    if (error instanceof TaskError) return fail(error.message)
    console.error('[task/lists]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
