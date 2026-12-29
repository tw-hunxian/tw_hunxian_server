import { requireAdminAuth } from '@/lib/admin/auth'
import { deleteExhibition, ExhibitionAdminError } from '@/lib/admin/exhibition'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/deleteExhibition
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const exhibitionId = Number(body.exhibition_id)
  if (!Number.isInteger(exhibitionId) || exhibitionId < 1) return fail('展馆ID格式有误')

  try {
    await deleteExhibition(exhibitionId)
    return ok(null)
  } catch (e) {
    if (e instanceof ExhibitionAdminError) return fail(e.message)
    console.error('[deleteExhibition]', e)
    return fail('失敗')
  }
}
