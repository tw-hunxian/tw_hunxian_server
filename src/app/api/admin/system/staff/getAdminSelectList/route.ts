import { ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getAdminSelectList } from '@/lib/admin/admin-select'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const data = await getAdminSelectList()
  return ok(data)
}
