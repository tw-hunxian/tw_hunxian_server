import { requireAdminAuth } from '@/lib/admin/auth'
import { getLimitedDetail, LimitedAdminError } from '@/lib/admin/limited-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/limited/detail — 对齐 LimitedController::detail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const limitedId = Number(searchParams.get('limited_id'))
  if (!Number.isInteger(limitedId) || limitedId < 1) return fail('一番赏 ID格式不正确')

  try {
    const data = await getLimitedDetail(limitedId)
    return ok(data)
  } catch (e) {
    if (e instanceof LimitedAdminError) return fail(e.message)
    console.error('[limited/detail]', e)
    return fail('操作失败')
  }
}
