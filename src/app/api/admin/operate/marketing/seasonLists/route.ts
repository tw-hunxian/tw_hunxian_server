import { requireAdminAuth } from '@/lib/admin/auth'
import { getSeasonLists } from '@/lib/admin/season-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/seasonLists — 对齐 SeasonController::lists
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const title = searchParams.get('title') ?? ''
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const stateRaw = searchParams.get('state')
  const isNormalRaw = searchParams.get('is_normal')

  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && !Number.isInteger(page)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('分页长度格式有误')

  let state = 0
  if (stateRaw != null && stateRaw !== '') {
    state = Number(stateRaw)
    if (![1, 2].includes(state)) return fail('参数格式有误')
  }

  let isNormal = -1
  if (isNormalRaw != null && isNormalRaw !== '') {
    isNormal = Number(isNormalRaw)
    if (![0, 1].includes(isNormal)) return fail('参数格式有误')
  }

  const data = await getSeasonLists({ page, limit, title, state, isNormal })
  return ok(data)
}
