import { requireAdminAuth } from '@/lib/admin/auth'
import { getBoundlessDetail, BoundlessAdminError } from '@/lib/admin/boundless-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/boundless/detail — 对齐 BoundlessController::detail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const boundlessId = Number(searchParams.get('boundless_id'))
  if (!Number.isInteger(boundlessId) || boundlessId < 1) return fail('无限赏 ID格式不正确')

  try {
    const data = await getBoundlessDetail(boundlessId)
    return ok(data)
  } catch (e) {
    if (e instanceof BoundlessAdminError) return fail(e.message)
    console.error('[boundless/detail]', e)
    return fail('操作失败')
  }
}
