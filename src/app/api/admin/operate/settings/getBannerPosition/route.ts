import { requireAdminAuth } from '@/lib/admin/auth'
import { getBannerPositionMap } from '@/lib/admin/banner-position'
import { ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/settings/getBannerPosition — { 分类名: id }
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response
  const data = await getBannerPositionMap()
  return ok(data)
}
