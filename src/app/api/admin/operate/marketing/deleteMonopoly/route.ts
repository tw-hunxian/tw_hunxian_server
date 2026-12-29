import { requireAdminAuth } from '@/lib/admin/auth'
import { deleteMonopoly, MonopolyAdminError } from '@/lib/admin/monopoly'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/deleteMonopoly — 对齐 MonopolyController::deleteMonopoly
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const monopolyId = Number(body.monopoly_id)
  if (body.monopoly_id == null || !Number.isInteger(monopolyId) || monopolyId < 1) {
    return fail('monopoly_id不能為空')
  }

  try {
    await deleteMonopoly(monopolyId)
    return ok(null)
  } catch (e) {
    if (e instanceof MonopolyAdminError) return fail(e.message)
    console.error('[deleteMonopoly]', e)
    return fail('大富翁刪除失敗')
  }
}
