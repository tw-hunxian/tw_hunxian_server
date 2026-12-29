import { requireAdminAuth } from '@/lib/admin/auth'
import { getBoxActivityDetail } from '@/lib/admin/box-activity-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getBoxActivityDetail — 对齐 BoxActivityController::getBoxActivityDetail
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const boxActivityId = Number(searchParams.get('box_activity_id'))
  if (!Number.isInteger(boxActivityId) || boxActivityId < 1) return fail('参数错误')

  const data = await getBoxActivityDetail(boxActivityId)
  if (!data) return fail('数据不存在')
  return ok(data)
}
