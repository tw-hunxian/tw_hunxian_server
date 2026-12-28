import { requireAdminAuth } from '@/lib/admin/auth'
import { releaseStages, StagesAdminError } from '@/lib/admin/stages-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/stages/release — 对齐 StagesController::release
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

  try {
    await releaseStages(stagesId)
    return ok(null)
  } catch (e) {
    if (e instanceof StagesAdminError) return fail(e.message)
    console.error('[stages/release]', e)
    return fail('操作失败')
  }
}
