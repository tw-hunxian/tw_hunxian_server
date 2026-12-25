import { requireAdminAuth } from '@/lib/admin/auth'
import { getLimitedNameMap } from '@/lib/admin/limited-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/limited/getLimitedName — 对齐 LimitedController::getLimitedName
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const typeRaw = searchParams.get('type')
  const type = typeRaw == null || typeRaw === '' ? NaN : Number(typeRaw)
  if (!Number.isInteger(type) || type < 0) return fail('玩法类型有误')

  const data = await getLimitedNameMap(type)
  return ok(data)
}
