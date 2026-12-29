import { requireAdminAuth } from '@/lib/admin/auth'
import { getTaskReceiveList } from '@/lib/admin/task-admin'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getTaskReceiveList — 对齐 TaskController::getTaskReceiveList
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && !Number.isInteger(page)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('分页长度格式有误')

  const taskIdRaw = searchParams.get('task_id')
  const taskId = taskIdRaw == null || taskIdRaw === '' ? 0 : Number(taskIdRaw)
  if (taskIdRaw != null && taskIdRaw !== '') {
    if (!Number.isInteger(taskId) || taskId < 1) return fail('任务ID格式不正确')
  }

  const code = searchParams.get('code') ?? ''
  const startDate = searchParams.get('start_date') ?? ''
  const endDate = searchParams.get('end_date') ?? ''

  // date 校验：有值时须能解析
  if (startDate && Number.isNaN(Date.parse(startDate))) return fail('start_date 不能为空')
  if (endDate && Number.isNaN(Date.parse(endDate))) return fail('end_date 不能为空')

  const data = await getTaskReceiveList({
    page,
    limit,
    task_id: taskId,
    code,
    start_date: startDate,
    end_date: endDate,
  })
  return ok(data)
}
