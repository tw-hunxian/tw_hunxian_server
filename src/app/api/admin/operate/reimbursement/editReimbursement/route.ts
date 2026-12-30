import { requireAdminAuth } from '@/lib/admin/auth'
import { ReimbursementAdminError, editReimbursement } from '@/lib/admin/reimbursement'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/reimbursement/editReimbursement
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
  if (body.input == null || String(body.input) === '') return fail('用途不能为空')
  const price = Number(body.price)
  if (!Number.isInteger(price)) return fail('金额不能为空')
  if (body.input_time == null || String(body.input_time) === '') return fail('报销时间不能为空')
  if (body.textarea == null || String(body.textarea) === '') return fail('说明不能为空')

  try {
    await editReimbursement({
      rbs_id: rbsId,
      input: String(body.input),
      price,
      input_time: String(body.input_time),
      textarea: String(body.textarea),
      adminId: auth.admin.admin_id,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof ReimbursementAdminError) return fail(e.message)
    console.error('[reimbursement/edit]', e)
    return fail('修改失败')
  }
}
