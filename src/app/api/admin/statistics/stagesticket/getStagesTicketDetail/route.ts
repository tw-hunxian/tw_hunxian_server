import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getStagesTicketDetail } from '@/lib/admin/stages-ticket-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const uid = Number(searchParams.get('uid'))
  const stagesId = Number(searchParams.get('stages_id'))
  if (!Number.isInteger(uid) || uid < 1) return fail('用户参数错误')
  if (!Number.isInteger(stagesId) || stagesId < 1) return fail('闯关赏参数错误')

  const list = await getStagesTicketDetail(stagesId, uid)
  return ok({ list })
}
