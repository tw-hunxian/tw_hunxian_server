import { requireAdminAuth } from '@/lib/admin/auth'
import { editStages, StagesAdminError } from '@/lib/admin/stages-mutate'
import { parseWriteBody } from '@/lib/admin/stages-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/stages/edit — 对齐 StagesController::edit（未清 tickets）
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const stagesId = Number(body.stages_id)
  if (!Number.isInteger(stagesId) || stagesId < 1) return fail('闯关 ID格式不正确')

  const parsed = parseWriteBody(body)
  if (!parsed.ok) return fail(parsed.msg)

  try {
    await editStages(stagesId, parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof StagesAdminError) return fail(e.message)
    console.error('[stages/edit]', e)
    return fail('操作失败')
  }
}
