import { requireAdminAuth } from '@/lib/admin/auth'
import { getMonopolyGridDetail, MonopolyAdminError } from '@/lib/admin/monopoly'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getMonopolyGridDetail — 对齐 MonopolyController::getMonopolyGridDetail
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const monopolyId = Number(searchParams.get('monopoly_id'))
  if (!Number.isInteger(monopolyId) || monopolyId < 0) return fail('monopoly_id不能為空')

  try {
    const data = await getMonopolyGridDetail(monopolyId)
    return ok(data)
  } catch (e) {
    if (e instanceof MonopolyAdminError) return fail(e.message)
    console.error('[getMonopolyGridDetail]', e)
    return fail('失败')
  }
}
