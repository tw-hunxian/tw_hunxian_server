import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getWinningRecord } from '@/lib/client/roll'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/roll/winningRecord — 1:1 迁移自 RollController::winningRecord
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
  const rollIdRaw = params.get('roll_id')
  const rollId = rollIdRaw === null || rollIdRaw === '' ? 0 : Number(rollIdRaw)
  if (rollIdRaw !== null && rollIdRaw !== '' && (!Number.isInteger(rollId) || rollId < 1)) {
    return fail('roll房格式有誤')
  }

  try {
    const data = await getWinningRecord(uid, rollId, page, pageSize)
    return ok(data)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
