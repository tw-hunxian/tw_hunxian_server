import { requireAdminAuth } from '@/lib/admin/auth'
import { getRollDetail } from '@/lib/admin/roll-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getRollDetail — 对齐 RollController::getRollDetail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const rollId = Number(searchParams.get('roll_id'))
  if (!Number.isInteger(rollId) || rollId < 1) return fail('roll_id 不能为空')

  const data = await getRollDetail(rollId)
  return ok(data)
}
