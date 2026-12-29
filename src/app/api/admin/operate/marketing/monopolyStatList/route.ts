import { requireAdminAuth } from '@/lib/admin/auth'
import { getUserMonopoly } from '@/lib/admin/monopoly'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/monopolyStatList — 对齐 MonopolyController::monopolyStatList
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const monopolyId = Number(searchParams.get('monopoly_id'))
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''
  const nickname = searchParams.get('nickname') ?? ''
  const phone = searchParams.get('phone') ?? ''
  const code = searchParams.get('code') ?? ''
  const userIdentityRaw = searchParams.get('user_identity')

  if (!Number.isInteger(monopolyId) || monopolyId < 0) return fail('monopoly_id不能為空')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  if (pageRaw == null || pageRaw === '' || !Number.isInteger(page) || page < 1) {
    return fail('分页格式有误')
  }
  const limit = limitRaw == null || limitRaw === '' ? 10 : Number(limitRaw)
  if (limitRaw != null && limitRaw !== '' && (!Number.isInteger(limit) || limit < 10 || limit > 50)) {
    return fail('分页长度格式有误')
  }
  if (userIdentityRaw != null && userIdentityRaw !== '') {
    const n = Number(userIdentityRaw)
    if (!Number.isInteger(n) || ![0, 1, 2].includes(n)) return fail('user_identity 不能为空')
  }

  const userIdentity = userIdentityRaw == null || userIdentityRaw === ''
    ? -1
    : Number(userIdentityRaw)

  const data = await getUserMonopoly({
    monopoly_id: monopolyId,
    page,
    limit,
    start_time: startTime,
    end_time: endTime,
    nickname,
    phone,
    code,
    user_identity: userIdentity,
  })
  return ok(data)
}
