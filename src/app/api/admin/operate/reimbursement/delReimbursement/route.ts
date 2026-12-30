import { requireAdminAuth } from '@/lib/admin/auth'
import { ReimbursementAdminError, delReimbursement } from '@/lib/admin/reimbursement'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/reimbursement/delReimbursement — status 软删
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const rbsId = Number(body.rbs_id)
  if (!Number.isInteger(rbsId) || rbsId < 1) return fail('rbs_id 不能为空')

  try {
    await delReimbursement(rbsId)
    return ok(null)
  } catch (e) {
    if (e instanceof ReimbursementAdminError) return fail(e.message)
    console.error('[reimbursement/del]', e)
    return fail('操作失败')
  }
}
