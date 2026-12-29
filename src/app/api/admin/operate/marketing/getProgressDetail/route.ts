import { requireAdminAuth } from '@/lib/admin/auth'
import { getProgressDetail } from '@/lib/admin/exhibition'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getProgressDetail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const exhibitionId = Number(searchParams.get('exhibition_id'))
  const uid = Number(searchParams.get('uid'))
  if (!Number.isInteger(exhibitionId) || exhibitionId < 1) return fail('展馆ID格式有误')
  if (!Number.isInteger(uid) || uid < 1) return fail('UID格式不正确')

  const data = await getProgressDetail(exhibitionId, uid)
  return ok(data)
}
