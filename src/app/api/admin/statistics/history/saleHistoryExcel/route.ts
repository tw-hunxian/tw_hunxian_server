import { fail } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { buildHistoryExcel, historyExcelFilename } from '@/lib/admin/pnl-history'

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

  const sortField = (searchParams.get('sort_field') || '').trim()
  const sortValue = (searchParams.get('sort_value') || '').trim()
  if (sortField && !SORT_FIELDS.has(sortField)) {
    return fail('排序字段参数错误')
  }
  if (sortValue && !['asc', 'desc'].includes(sortValue)) {
    return fail('排序方式参数错误')
  }

  const buffer = await buildHistoryExcel({
    code,
    phone,
    startDate,
    endDate,
    sortField,
    sortValue,
  })

  const filename = historyExcelFilename(startDate, endDate)
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  })
}
