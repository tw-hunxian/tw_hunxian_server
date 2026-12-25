import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getGiftStatistics } from '@/lib/admin/gift-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const code = (searchParams.get('code') || '').trim()
  const goodName = searchParams.get('name') || ''
  const adminId = searchParams.get('admin_id') || ''
  const userIdentityRaw = searchParams.get('user_identity')
  const userIdentity = userIdentityRaw === null || userIdentityRaw === '' ? 0 : Number(userIdentityRaw)
  if (![0, 1, 2].includes(userIdentity)) return fail('用户身份参数错误')

  if (adminId && (!Number.isInteger(Number(adminId)) || Number(adminId) < 1)) {
    return fail('管理员参数错误')
  }

  // 对齐旧 giftStatisticsList：page=1 limit=1000 type=1
  const data = await getGiftStatistics(1, 1000, {
    code,
    adminId,
    startDate,
    endDate,
    goodName,
    userIdentity,
  }, 1)
  return ok(data)
}
