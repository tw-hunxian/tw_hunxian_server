import { requireAdminAuth } from '@/lib/admin/auth'
import { baseEditStages, StagesAdminError } from '@/lib/admin/stages-mutate'
import { parseWriteBody } from '@/lib/admin/stages-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/stages/baseEdit — 对齐 StagesController::baseEdit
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

  // baseEdit 不强制校验 price，但 PHP profit_rate 仍用 params.price
  const parsed = parseWriteBody(body, { requirePrice: false, requirePrizeId: true })
  if (!parsed.ok) return fail(parsed.msg)

  try {
    await baseEditStages({ ...parsed.data, stages_id: stagesId })
    return ok(null)
  } catch (e) {
    if (e instanceof StagesAdminError) return fail(e.message)
    console.error('[stages/baseEdit]', e)
    return fail('操作失败')
  }
}
