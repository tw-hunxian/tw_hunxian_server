import { requireAdminAuth } from '@/lib/admin/auth'
import { releaseTask, TaskAdminError } from '@/lib/admin/task-admin'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/releaseTask — 对齐 TaskController::releaseTask
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const taskId = Number(body.task_id)
  if (!Number.isInteger(taskId) || taskId < 1) return fail('任务ID格式不正确')

  try {
    await releaseTask(taskId)
    return ok(null)
  } catch (e) {
    if (e instanceof TaskAdminError) return fail(e.message)
    console.error('[releaseTask]', e)
    return fail('失败')
  }
}
