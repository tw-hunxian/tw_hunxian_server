import { requireAdminAuth } from '@/lib/admin/auth'
import { editKing, KingAdminError } from '@/lib/admin/king-mutate'
import { KING_NAME, parseWriteBody } from '@/lib/admin/king-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/king/edit — 对齐 KingController::edit
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const kingId = Number(body.king_id)
  if (!Number.isInteger(kingId) || kingId < 1) return fail(`${KING_NAME} ID格式不正确`)

  const parsed = parseWriteBody(body)
  if (!parsed.ok) return fail(parsed.msg)

  try {
    await editKing(kingId, parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof KingAdminError) return fail(e.message)
    console.error('[king/edit]', e)
    return fail('操作失败')
  }
}
