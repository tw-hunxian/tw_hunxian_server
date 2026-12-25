import { fail } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { boxPlayExcelFilename, outBoxPlayExcel } from '@/lib/admin/boxplay-statistics'

const SORT_FIELDS = new Set(['total_price', 'profit'])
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

  const code = (searchParams.get('code') || '').trim()
  const sortField = (searchParams.get('sort_field') || '').trim()
  const sortValue = (searchParams.get('sort_value') || '').trim()

  if (sortField && !SORT_FIELDS.has(sortField)) return fail('排序字段参数错误')
  if (sortValue && !SORT_VALUES.has(sortValue)) return fail('排序方式参数错误')

  const buffer = await outBoxPlayExcel(
    { playType, startDate, endDate, code },
    sortField,
    sortValue,
  )
  const filename = boxPlayExcelFilename(startDate, endDate)
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  })
}
