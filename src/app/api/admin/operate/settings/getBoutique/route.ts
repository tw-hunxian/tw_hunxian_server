import { requireAdminAuth } from '@/lib/admin/auth'
import { getBoutiqueSelect } from '@/lib/admin/boutique-list'
import { ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/settings/getBoutique
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const data = await getBoutiqueSelect()
  return ok(data)
}
