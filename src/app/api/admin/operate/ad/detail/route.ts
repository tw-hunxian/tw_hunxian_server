import { requireAdminAuth } from '@/lib/admin/auth'
import { AdAdminError, getAdDetail } from '@/lib/admin/ad'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/ad/detail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const adId = Number(new URL(req.url).searchParams.get('ad_id'))
  if (!Number.isInteger(adId) || adId < 1) return fail('广告ID格式不正确')

  try {
    const data = await getAdDetail(adId)
    return ok(data)
  } catch (e) {
    if (e instanceof AdAdminError) return fail(e.message)
    console.error('[ad/detail]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
