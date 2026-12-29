import { requireAdminAuth } from '@/lib/admin/auth'
import { deleteWishExhibition, WishExhibitionAdminError } from '@/lib/admin/wish-exhibition-admin'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/deleteWishExhibition
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const wishExhibitionId = Number(body.wish_exhibition_id)
  if (!Number.isInteger(wishExhibitionId) || wishExhibitionId < 1) return fail('展馆ID格式有误')

  try {
    await deleteWishExhibition(wishExhibitionId)
    return ok(null)
  } catch (e) {
    if (e instanceof WishExhibitionAdminError) return fail(e.message)
    console.error('[deleteWishExhibition]', e)
    return fail('失敗')
  }
}
