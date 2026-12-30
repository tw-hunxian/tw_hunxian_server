import { requireAdminAuth } from '@/lib/admin/auth'
import { BannerPositionAdminError, delBannerPosition } from '@/lib/admin/banner-position'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/delBannerPosition
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const id = Number(body.banner_position_id)
  if (!Number.isInteger(id) || id < 1) return fail('ID格式不正确')

  try {
    await delBannerPosition(id)
    return ok(null)
  } catch (e) {
    if (e instanceof BannerPositionAdminError) return fail(e.message)
    console.error('[delBannerPosition]', e)
    return fail('删除失败')
  }
}
