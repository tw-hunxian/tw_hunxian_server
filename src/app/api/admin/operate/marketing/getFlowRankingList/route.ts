import { requireAdminAuth } from '@/lib/admin/auth'
import { FlowRankingAdminError, getFlowRankingList } from '@/lib/admin/flow-ranking'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getFlowRankingList — 对齐 FlowRankingController::getFlowRankingList
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const pageRaw = url.searchParams.get('page')
  const limitRaw = url.searchParams.get('limit')
  const isReleaseRaw = url.searchParams.get('is_release')
  const statusRaw = url.searchParams.get('status')
  const title = url.searchParams.get('title') ?? ''

  const page = pageRaw != null && pageRaw !== '' ? Number(pageRaw) : 1
  const limit = limitRaw != null && limitRaw !== '' ? Number(limitRaw) : 20
  if (pageRaw != null && pageRaw !== '' && !Number.isInteger(page)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('分页长度格式有误')
  if (typeof title !== 'string') return fail('标题格式不正确')

  let isRelease: number | null = null
  if (isReleaseRaw != null && isReleaseRaw !== '') {
    isRelease = Number(isReleaseRaw)
    if (![0, 1].includes(isRelease)) return fail('显示状态格式不正确')
  }
  let status: number | null = null
  if (statusRaw != null && statusRaw !== '') {
    status = Number(statusRaw)
    if (![0, 1].includes(status)) return fail('status 格式不正确')
  }

  try {
    const data = await getFlowRankingList({ page, limit, title, isRelease, status })
    return ok(data)
  } catch (e) {
    if (e instanceof FlowRankingAdminError) return fail(e.message)
    console.error('[getFlowRankingList]', e)
    return fail('失败')
  }
}
