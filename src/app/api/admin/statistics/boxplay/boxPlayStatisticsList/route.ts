import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { boxPlayStatisticsList } from '@/lib/admin/boxplay-statistics'

const SORT_FIELDS = new Set(['integral', 'price', 'total_price', 'profit'])
const SORT_VALUES = new Set(['asc', 'desc'])

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const playType = Number(searchParams.get('play_type') || 1)
  if (!Number.isInteger(playType) || playType < 1 || playType > 8) {
    return fail('玩法类型参数错误')
  }

  const page = Math.max(1, Number(searchParams.get('page') || 1) || 1)
  const limit = Math.max(10, Number(searchParams.get('limit') || 10) || 10)
  const code = (searchParams.get('code') || '').trim()
  const sortField = (searchParams.get('sort_field') || '').trim()
  const sortValue = (searchParams.get('sort_value') || '').trim()

  if (sortField && !SORT_FIELDS.has(sortField)) return fail('排序字段参数错误')
  if (sortValue && !SORT_VALUES.has(sortValue)) return fail('排序方式参数错误')

  const data = await boxPlayStatisticsList(
    page,
    limit,
    { playType, startDate, endDate, code },
    sortField,
    sortValue,
  )
  return ok(data)
}
