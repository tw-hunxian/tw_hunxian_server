import { requireAdminAuth } from '@/lib/admin/auth'
import { AdAdminError, releaseAd } from '@/lib/admin/ad'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/ad/release
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const adId = Number(body.ad_id)
  if (!Number.isInteger(adId) || adId < 1) return fail('广告ID格式不正确')

  try {
    await releaseAd(adId)
    return ok(null)
  } catch (e) {
    if (e instanceof AdAdminError) return fail(e.message)
    console.error('[ad/release]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
