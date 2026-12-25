import { requireAdminAuth } from '@/lib/admin/auth'
import { getLimitedBoxDetail, LimitedAdminError } from '@/lib/admin/limited-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/limited/box — 对齐 LimitedController::box
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const limitedId = Number(searchParams.get('limited_id'))
  if (!Number.isInteger(limitedId) || limitedId < 1) return fail('一番赏 ID格式不正确')

  const boxRaw = searchParams.get('limited_box_id')
  const limitedBoxId = boxRaw == null || boxRaw === '' ? 0 : Number(boxRaw)
  if (boxRaw != null && boxRaw !== '' && (!Number.isInteger(limitedBoxId) || limitedBoxId < 1)) {
    return fail('箱子 ID格式不正确')
  }

  try {
    const data = await getLimitedBoxDetail(limitedId, limitedBoxId)
    return ok(data)
  } catch (e) {
    if (e instanceof LimitedAdminError) return fail(e.message)
    console.error('[limited/box]', e)
    return fail('操作失败')
  }
}
