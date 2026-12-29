import { requireAdminAuth } from '@/lib/admin/auth'
import { getMonopolyList } from '@/lib/admin/monopoly'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getMonopolyList — 对齐 MonopolyController::getMonopolyList
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const title = searchParams.get('title') ?? ''
  const isReleaseRaw = searchParams.get('is_release')
  const statusRaw = searchParams.get('status')
  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')

  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)

  if (title !== '' && typeof title !== 'string') return fail('标题格式不正确')
  if (isReleaseRaw != null && isReleaseRaw !== '') {
    const n = Number(isReleaseRaw)
    if (!Number.isInteger(n) || n < 0 || n > 1) return fail('显示状态格式不正确')
  }
  if (statusRaw != null && statusRaw !== '') {
    const n = Number(statusRaw)
    if (!Number.isInteger(n) || n < 0 || n > 1) return fail('status 格式不正确')
  }
  if (pageRaw != null && pageRaw !== '' && (!Number.isInteger(page) || page < 1)) {
    return fail('分页格式有误')
  }
  if (limitRaw != null && limitRaw !== '' && (!Number.isInteger(limit) || limit < 10 || limit > 50)) {
    return fail('分页长度格式有误')
  }

  const data = await getMonopolyList({
    title,
    is_release: isReleaseRaw == null || isReleaseRaw === '' ? null : Number(isReleaseRaw),
    status: statusRaw == null || statusRaw === '' ? null : Number(statusRaw),
    start_time: startTime,
    end_time: endTime,
    page,
    limit,
  })
  return ok(data)
}
