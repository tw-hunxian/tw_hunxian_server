import { requireAdminAuth } from '@/lib/admin/auth'
import { copyCasing, CasingAdminError } from '@/lib/admin/casing-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/casing/copy — 对齐 CasingController::copy
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const casingId = Number(body.casing_id)
  if (!Number.isInteger(casingId) || casingId < 1) return fail('箱子赏 ID格式不正确')

  try {
    await copyCasing(casingId)
    return ok(null)
  } catch (e) {
    if (e instanceof CasingAdminError) return fail(e.message)
    console.error('[casing/copy]', e)
    return fail('操作失败')
  }
}
