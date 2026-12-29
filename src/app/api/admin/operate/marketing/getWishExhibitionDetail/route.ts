import { requireAdminAuth } from '@/lib/admin/auth'
import { getWishExhibitionDetail, WishExhibitionAdminError } from '@/lib/admin/wish-exhibition-admin'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getWishExhibitionDetail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const wishExhibitionId = Number(searchParams.get('wish_exhibition_id'))
  if (!Number.isInteger(wishExhibitionId) || wishExhibitionId < 1) return fail('展馆ID格式有误')

  try {
    const data = await getWishExhibitionDetail(wishExhibitionId)
    return ok(data)
  } catch (e) {
    if (e instanceof WishExhibitionAdminError) return fail(e.message)
    console.error('[getWishExhibitionDetail]', e)
    return fail('失敗')
  }
}
