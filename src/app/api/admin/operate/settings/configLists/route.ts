import { requireAdminAuth } from '@/lib/admin/auth'
import { getConfigLists } from '@/lib/admin/config-settings'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/settings/configLists — 对齐 ConfigController::lists
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const groupRaw = searchParams.get('group')
  if (groupRaw != null && groupRaw !== '' && typeof groupRaw !== 'string') {
    return fail('分组格式不正确')
  }

  const data = await getConfigLists(groupRaw ?? undefined)
  return ok(data)
}
