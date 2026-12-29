import { requireAdminAuth } from '@/lib/admin/auth'
import { getTaskList } from '@/lib/admin/task-admin'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getTaskList — 对齐 TaskController::getTaskList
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

  const taskName = searchParams.get('task_name') ?? ''
  if (searchParams.has('task_name') && taskName !== '' && typeof taskName !== 'string') {
    return fail('任务名称格式有误')
  }

  const taskCategoryRaw = searchParams.get('task_category')
  const taskCategory = taskCategoryRaw == null || taskCategoryRaw === '' ? 0 : Number(taskCategoryRaw)
  if (taskCategoryRaw != null && taskCategoryRaw !== '') {
    if (!Number.isInteger(taskCategory) || ![1, 2].includes(taskCategory)) {
      return fail('任务分类格式有误')
    }
  }

  const taskTypeRaw = searchParams.get('task_type')
  const taskType = taskTypeRaw == null || taskTypeRaw === '' ? 0 : Number(taskTypeRaw)
  if (taskTypeRaw != null && taskTypeRaw !== '') {
    if (!Number.isInteger(taskType) || ![1, 2].includes(taskType)) {
      return fail('任务类型格式有误')
    }
  }

  const isReleaseRaw = searchParams.get('is_release')
  const isRelease = isReleaseRaw == null || isReleaseRaw === '' ? -1 : Number(isReleaseRaw)
  if (isReleaseRaw != null && isReleaseRaw !== '') {
    if (!Number.isInteger(isRelease) || ![0, 1].includes(isRelease)) {
      return fail('显示状态格式不正确')
    }
  }

  const statusRaw = searchParams.get('status')
  const status = statusRaw == null || statusRaw === '' ? -1 : Number(statusRaw)
  if (statusRaw != null && statusRaw !== '') {
    if (!Number.isInteger(status) || ![0, 1].includes(status)) {
      return fail('status 格式不正确')
    }
  }

  const data = await getTaskList({
    page,
    limit,
    task_name: taskName,
    task_category: taskCategory,
    task_type: taskType,
    is_release: isRelease,
    status,
  })
  return ok(data)
}
