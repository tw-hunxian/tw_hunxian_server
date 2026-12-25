import { ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getGoodsCategoryOptions } from '@/lib/admin/goods-list'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const list = await getGoodsCategoryOptions()
  return ok(list)
}
