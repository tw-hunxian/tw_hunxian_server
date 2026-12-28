import { requireAdminAuth } from '@/lib/admin/auth'
import { getCasingDetail, CasingAdminError } from '@/lib/admin/casing-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/casing/detail — 对齐 CasingController::detail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const casingId = Number(searchParams.get('casing_id'))
  if (!Number.isInteger(casingId) || casingId < 1) return fail('箱子赏 ID格式不正确')

  try {
    const data = await getCasingDetail(casingId)
    return ok(data)
  } catch (e) {
    if (e instanceof CasingAdminError) return fail(e.message)
    console.error('[casing/detail]', e)
    return fail('操作失败')
  }
}
