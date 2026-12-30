import { requireAdminAuth } from '@/lib/admin/auth'
import { BannerAdminError, delBanner } from '@/lib/admin/banner'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/swiper/delBanner — 对齐 BannerController::del
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const bannerId = Number(body.banner_id)
  if (!Number.isInteger(bannerId) || bannerId < 1) return fail('轮播ID格式不正确')

  try {
    await delBanner(bannerId)
    return ok(null)
  } catch (e) {
    if (e instanceof BannerAdminError) return fail(e.message)
    console.error('[delBanner]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
