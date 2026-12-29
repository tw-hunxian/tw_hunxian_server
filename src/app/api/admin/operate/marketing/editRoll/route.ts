import { requireAdminAuth } from '@/lib/admin/auth'
import { editRoll, RollAdminError } from '@/lib/admin/roll-mutate'
import { parseWriteBody } from '@/lib/admin/roll-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/editRoll — 对齐 RollController::editRoll
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  // PHP editRoll 不校验 start_time < end_time
  const parsed = parseWriteBody(body, { requireOfficial: true, checkTimeOrder: false })
  if (!parsed.ok) return fail(parsed.msg)
  if (!parsed.data.roll_id) return fail('roll_id 不能为空')

  try {
    await editRoll(
      {
        ...parsed.data,
        roll_id: parsed.data.roll_id,
        is_official: Number(parsed.data.is_official),
      },
      auth.admin.admin_id,
    )
    return ok(null)
  } catch (e) {
    if (e instanceof RollAdminError) return fail(e.message)
    console.error('[editRoll]', e)
    return fail('失败')
  }
}
