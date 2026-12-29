import { requireAdminAuth } from '@/lib/admin/auth'
import { ExhibitionAdminError, getExhibitionDetail } from '@/lib/admin/exhibition'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getExhibitionDetail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const exhibitionId = Number(searchParams.get('exhibition_id'))
  if (!Number.isInteger(exhibitionId) || exhibitionId < 1) return fail('展馆ID格式有误')

  try {
    const data = await getExhibitionDetail(exhibitionId)
    return ok(data)
  } catch (e) {
    if (e instanceof ExhibitionAdminError) return fail(e.message)
    console.error('[getExhibitionDetail]', e)
    return fail('失敗')
  }
}
