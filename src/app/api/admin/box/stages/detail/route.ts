import { requireAdminAuth } from '@/lib/admin/auth'
import { getStagesDetail, StagesAdminError } from '@/lib/admin/stages-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/stages/detail — 对齐 StagesController::detail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const stagesId = Number(searchParams.get('stages_id'))
  if (!Number.isInteger(stagesId) || stagesId < 1) return fail('闯关 ID格式不正确')

  try {
    const data = await getStagesDetail(stagesId)
    return ok(data)
  } catch (e) {
    if (e instanceof StagesAdminError) return fail(e.message)
    console.error('[stages/detail]', e)
    return fail('操作失败')
  }
}
