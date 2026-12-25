import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { pointsStatistics } from '@/lib/admin/points-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const code = (searchParams.get('code') || '').trim()
  const typeRaw = searchParams.get('type')
  const type = typeRaw === null || typeRaw === '' ? '' : Number(typeRaw)
  if (type !== '' && ![1, 2].includes(type as number)) return fail('类型参数错误')

  const adminId = searchParams.get('admin_id') || ''
  if (adminId && (!Number.isInteger(Number(adminId)) || Number(adminId) < 1)) {
    return fail('管理员参数错误')
  }

  const userIdentityRaw = searchParams.get('user_identity')
  const userIdentity = userIdentityRaw === null || userIdentityRaw === '' ? 0 : Number(userIdentityRaw)
  if (![0, 1, 2].includes(userIdentity)) return fail('用户身份不能为空')

  const data = await pointsStatistics({
    code,
    adminId,
    type,
    userIdentity,
    startDate,
    endDate,
  })
  return ok(data)
}
