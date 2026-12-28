import { requireAdminAuth } from '@/lib/admin/auth'
import { getDetail, GoldenkeyAdminError } from '@/lib/admin/goldenkey-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/goldenkey/detail — 对齐 GoldenkeyController::detail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const goldenkeyId = Number(searchParams.get('goldenkey_id'))
  if (!Number.isInteger(goldenkeyId) || goldenkeyId < 1) return fail('钥匙赏 ID格式不正确')

  try {
    const data = await getDetail(goldenkeyId)
    return ok(data)
  } catch (e) {
    if (e instanceof GoldenkeyAdminError) return fail(e.message)
    console.error('[goldenkey/detail]', e)
    return fail('操作失败')
  }
}
