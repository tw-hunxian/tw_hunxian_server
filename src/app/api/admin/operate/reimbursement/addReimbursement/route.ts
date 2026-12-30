import { requireAdminAuth } from '@/lib/admin/auth'
import { ReimbursementAdminError, addReimbursement } from '@/lib/admin/reimbursement'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/reimbursement/addReimbursement
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  if (body.input == null || String(body.input) === '') return fail('用途不能为空')
  const price = Number(body.price)
  if (!Number.isInteger(price)) return fail('金额不能为空')
  if (body.input_time == null || String(body.input_time) === '') return fail('报销时间不能为空')
  if (body.textarea == null || String(body.textarea) === '') return fail('说明不能为空')

  try {
    await addReimbursement({
      input: String(body.input),
      price,
      input_time: String(body.input_time),
      textarea: String(body.textarea),
      adminId: auth.admin.admin_id,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof ReimbursementAdminError) return fail(e.message)
    console.error('[reimbursement/add]', e)
    return fail('添加失败')
  }
}
