import { requireAdminAuth } from '@/lib/admin/auth'
import { getKingDetail, KingAdminError } from '@/lib/admin/king-list'
import { KING_NAME } from '@/lib/admin/king-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/king/detail — 对齐 KingController::detail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const kingId = Number(searchParams.get('king_id'))
  if (!Number.isInteger(kingId) || kingId < 1) return fail(`${KING_NAME} ID格式不正确`)

  try {
    const data = await getKingDetail(kingId)
    return ok(data)
  } catch (e) {
    if (e instanceof KingAdminError) return fail(e.message)
    console.error('[king/detail]', e)
    return fail('操作失败')
  }
}
