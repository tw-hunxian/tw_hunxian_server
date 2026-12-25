import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getSaleHistoryList } from '@/lib/admin/pnl-history'

const SORT_FIELDS = new Set([
  'mall_sum_price',
  'cash_sum_price',
  'total_price',
  'total_profit',
  'recharge_integral',
  'sum_integral',
])

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate || !endDate) {
    return fail('开始时间不能为空')
  }

  const code = (searchParams.get('code') || '').trim()
  const phone = (searchParams.get('phone') || '').trim()
  const page = Math.max(1, Number(searchParams.get('page') || 1) || 1)
  const limit = Math.max(10, Number(searchParams.get('limit') || 10) || 10)

  const sortField = (searchParams.get('sort_field') || '').trim()
  const sortValue = (searchParams.get('sort_value') || '').trim()
  if (sortField && !SORT_FIELDS.has(sortField)) {
    return fail('排序字段参数错误')
  }
  if (sortValue && !['asc', 'desc'].includes(sortValue)) {
    return fail('排序方式参数错误')
  }

  const data = await getSaleHistoryList({
    page,
    limit,
    code,
    phone,
    startDate,
    endDate,
    sortField,
    sortValue,
  })
  return ok(data)
}
