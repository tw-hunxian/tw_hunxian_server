import { requireAdminAuth } from '@/lib/admin/auth'
import { getWinningRecord, LimitedAdminError } from '@/lib/admin/limited-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/limited/winningRecord — 对齐 LimitedController::winningRecord
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const limitedBoxId = Number(searchParams.get('limited_box_id'))
  if (!Number.isInteger(limitedBoxId) || limitedBoxId < 1) return fail('箱子 ID格式不正确')

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (!Number.isInteger(page)) return fail('分页格式有误')
  if (!Number.isInteger(limit)) return fail('分页长度格式有误')

  try {
    const data = await getWinningRecord(limitedBoxId, page, limit)
    return ok(data)
  } catch (e) {
    if (e instanceof LimitedAdminError) return fail(e.message)
    console.error('[limited/winningRecord]', e)
    return fail('操作失败')
  }
}
