import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getPrizeBagLists } from '@/lib/client/prize-bag'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/prizeBag/lists — 1:1 迁移自 PrizeBagController::lists
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const { searchParams } = new URL(request.url)
  const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1)
  const pageSizeRaw = Number(searchParams.get('page_size') ?? 50) || 50
  const pageSize = Math.max(10, pageSizeRaw)
  const action = Number(searchParams.get('action') ?? 0)
  const source = (searchParams.get('source') ?? '').trim()
  const sortField = (searchParams.get('sort_field') ?? '').trim()
  const sortValue = (searchParams.get('sort_value') ?? '').trim()
  const startTime = (searchParams.get('start_time') ?? '').trim()
  const endTime = (searchParams.get('end_time') ?? '').trim()

  // 校验规则对齐旧库 Validator：action in 0,1,6；sort / source / 日期可选
  if (![0, 1, 6].includes(action)) return fail('action參數錯誤')
  if (source && source !== 'roll') return fail('source參數錯誤')
  if (sortField && sortField !== 'recovery_price') return fail('sort_field參數錯誤')
  if (sortValue && !['asc', 'desc'].includes(sortValue)) return fail('sort_value參數錯誤')
  if (startTime && Number.isNaN(Date.parse(startTime.replace(' ', 'T')))) return fail('start_time參數錯誤')
  if (endTime && Number.isNaN(Date.parse(endTime.replace(' ', 'T')))) return fail('end_time參數錯誤')

  try {
    const data = await getPrizeBagLists({
      page,
      pageSize,
      uid,
      action,
      source,
      sortField,
      sortValue,
      startTime,
      endTime,
    })
    return ok(data)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
