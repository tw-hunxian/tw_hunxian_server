import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getMyCodeList } from '@/lib/client/roll'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/roll/myCodeList — 1:1 迁移自 RollController::myCodeList
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const params = new URL(request.url).searchParams
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1)
  const pageSizeRaw = Number(params.get('page_size') ?? 20) || 20
  const pageSize = Math.min(50, Math.max(10, pageSizeRaw))
  const rollId = Number(params.get('roll_id') ?? 0)
  const action = Number(params.get('action') ?? 0)

  if (!Number.isInteger(rollId) || rollId < 1) return fail('roll房格式有誤')
  if (![0, 1].includes(action)) return fail('action參數錯誤')

  try {
    const data = await getMyCodeList(uid, rollId, page, pageSize, action)
    return ok(data)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
