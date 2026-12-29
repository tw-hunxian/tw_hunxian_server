import { requireAdminAuth } from '@/lib/admin/auth'
import { getBoxActivityList } from '@/lib/admin/box-activity-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getBoxActivityList — 对齐 BoxActivityController::getBoxActivityList
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const boxType = Number(searchParams.get('box_type'))
  if (!Number.isInteger(boxType)) return fail('盒子类型格式不正确')

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && !Number.isInteger(page)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('分页长度格式有误')

  const isReleaseRaw = searchParams.get('is_release')
  let isRelease: number | null = null
  if (isReleaseRaw !== null && isReleaseRaw !== '') {
    const n = Number(isReleaseRaw)
    if (!Number.isInteger(n)) return fail('显示状态格式不正确')
    isRelease = n
  }

  const statusRaw = searchParams.get('status')
  let status: number | null = null
  if (statusRaw !== null && statusRaw !== '') {
    const n = Number(statusRaw)
    if (!Number.isInteger(n)) return fail('status 格式不正确')
    status = n
  }

  const data = await getBoxActivityList({
    box_type: boxType,
    page,
    limit,
    name: searchParams.get('name') ?? '',
    box_name: searchParams.get('box_name') ?? '',
    is_release: isRelease,
    status,
  })
  return ok(data)
}
