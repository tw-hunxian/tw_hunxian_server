import { requireAdminAuth } from '@/lib/admin/auth'
import { getWishProgressDetail } from '@/lib/admin/wish-exhibition-admin'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getWishProgressDetail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const recordsId = Number(searchParams.get('user_wish_exhibition_records_id'))
  if (!Number.isInteger(recordsId) || recordsId < 1) return fail('記錄ID格式不正确')

  const data = await getWishProgressDetail(recordsId)
  return ok(data)
}
