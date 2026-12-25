import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getMilkSubsidySale } from '@/lib/admin/milk-subsidy-sale'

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
  const type = typeRaw ? Number(typeRaw) : 0
  if (typeRaw && ![1, 2, 3, 4].includes(type)) return fail('奶补类型参数错误')

  const coinType = Number(searchParams.get('coin_type'))
  if (![1, 2, 3].includes(coinType)) return fail('货币类型参数错误')

  const adminIdRaw = searchParams.get('admin_id')
  const adminId = adminIdRaw ? Number(adminIdRaw) : 0
  if (adminIdRaw && (!Number.isInteger(adminId) || adminId < 1)) return fail('管理员参数错误')

  const data = await getMilkSubsidySale({
    startDate,
    endDate,
    type,
    code,
    adminId,
    coinType,
  })
  return ok(data)
}
