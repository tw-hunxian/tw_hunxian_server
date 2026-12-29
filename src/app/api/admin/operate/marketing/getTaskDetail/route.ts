import { requireAdminAuth } from '@/lib/admin/auth'
import { getTaskDetail } from '@/lib/admin/task-admin'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getTaskDetail — 对齐 TaskController::getTaskDetail
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const taskId = Number(searchParams.get('task_id'))
  if (!Number.isInteger(taskId) || taskId < 1) return fail('任务ID格式不正确')

  const data = await getTaskDetail(taskId)
  if (!data) return fail('數據不存在')
  return ok(data)
}
