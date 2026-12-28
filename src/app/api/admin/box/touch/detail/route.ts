import { requireAdminAuth } from '@/lib/admin/auth'
import { getTouchDetail, TouchAdminError } from '@/lib/admin/touch-list'
import { TOUCH_NAME } from '@/lib/admin/touch-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/touch/detail — 对齐 TouchController::detail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const touchId = Number(searchParams.get('touch_id'))
  if (!Number.isInteger(touchId) || touchId < 1) return fail(`${TOUCH_NAME} ID格式不正确`)

  try {
    const data = await getTouchDetail(touchId)
    return ok(data)
  } catch (e) {
    if (e instanceof TouchAdminError) return fail(e.message)
    console.error('[touch/detail]', e)
    return fail('操作失败')
  }
}
