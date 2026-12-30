import { requireAdminAuth } from '@/lib/admin/auth'
import { addBannerPosition, BannerPositionAdminError } from '@/lib/admin/banner-position'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/addBannerPosition
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  if (typeof body.position_title !== 'string' || !body.position_title.trim()) {
    return fail('轮播图位置不能为空')
  }
  let weigh: number | undefined
  if (body.weigh != null && body.weigh !== '') {
    weigh = Number(body.weigh)
    if (!Number.isInteger(weigh)) return fail('权重格式不正确')
  }

  try {
    await addBannerPosition({ position_title: body.position_title, weigh })
    return ok(null)
  } catch (e) {
    if (e instanceof BannerPositionAdminError) return fail(e.message)
    console.error('[addBannerPosition]', e)
    return fail('添加失败')
  }
}
