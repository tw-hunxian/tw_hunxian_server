import { requireAdminAuth } from '@/lib/admin/auth'
import { BannerPositionAdminError, editBannerPosition } from '@/lib/admin/banner-position'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/editBannerPosition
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
  if (typeof body.position_title !== 'string' || !body.position_title.trim()) {
    return fail('轮播图位置不能为空')
  }
  let weigh: number | undefined
  if (body.weigh != null && body.weigh !== '') {
    weigh = Number(body.weigh)
    if (!Number.isInteger(weigh)) return fail('权重格式不正确')
  }

  try {
    await editBannerPosition({
      banner_position_id: id,
      position_title: body.position_title,
      weigh,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof BannerPositionAdminError) return fail(e.message)
    console.error('[editBannerPosition]', e)
    return fail('编辑失败')
  }
}
