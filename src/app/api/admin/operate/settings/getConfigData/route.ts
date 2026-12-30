import { requireAdminAuth } from '@/lib/admin/auth'
import { getConfigData } from '@/lib/admin/config-settings'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/settings/getConfigData
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const name = (new URL(req.url).searchParams.get('name') ?? '').trim()
  if (!name) return fail('名称不能为空')

  const data = await getConfigData(name)
  return ok(data)
}
