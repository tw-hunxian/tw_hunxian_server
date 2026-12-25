import { requireAdminAuth } from '@/lib/admin/auth'
import { getCategorySelectMap } from '@/lib/admin/category-select'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/settings/getCategorySelect — 对齐 CategoryController::getCategorySelect
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const pidRaw = searchParams.get('pid')
  if (pidRaw == null || pidRaw === '') return fail('请选择所属玩法')
  const pid = Number(pidRaw)
  if (!Number.isInteger(pid)) return fail('请选择所属玩法')

  const data = await getCategorySelectMap(pid)
  return ok(data)
}
