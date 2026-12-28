import { requireAdminAuth } from '@/lib/admin/auth'
import { editTouch, TouchAdminError } from '@/lib/admin/touch-mutate'
import { parseWriteBody, TOUCH_NAME } from '@/lib/admin/touch-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/touch/edit — 对齐 TouchController::edit
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const touchId = Number(body.touch_id)
  if (!Number.isInteger(touchId) || touchId < 1) return fail(`${TOUCH_NAME} ID格式不正确`)

  const parsed = parseWriteBody(body)
  if (!parsed.ok) return fail(parsed.msg)

  try {
    await editTouch(touchId, parsed.data)
    return ok(null)
  } catch (e) {
    if (e instanceof TouchAdminError) return fail(e.message)
    console.error('[touch/edit]', e)
    return fail('操作失败')
  }
}
