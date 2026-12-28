import { requireAdminAuth } from '@/lib/admin/auth'
import { releaseGoldenkey, GoldenkeyAdminError } from '@/lib/admin/goldenkey-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/goldenkey/release — 对齐 GoldenkeyController::release
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const goldenkeyId = Number(body.goldenkey_id)
  if (!Number.isInteger(goldenkeyId) || goldenkeyId < 1) return fail('钥匙赏 ID格式不正确')

  try {
    await releaseGoldenkey(goldenkeyId)
    return ok(null)
  } catch (e) {
    if (e instanceof GoldenkeyAdminError) return fail(e.message)
    console.error('[goldenkey/release]', e)
    return fail('操作失败')
  }
}
