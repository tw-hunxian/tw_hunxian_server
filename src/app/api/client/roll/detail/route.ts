import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getRollDetail, RollDetailError } from '@/lib/client/roll'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/roll/detail — 1:1 迁移自 RollController::detail（只读，不含 join）
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const rollId = Number(new URL(request.url).searchParams.get('roll_id') ?? 0)
  if (!Number.isInteger(rollId) || rollId < 1) return fail('roll房格式有誤')

  try {
    const data = await getRollDetail(uid, rollId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof RollDetailError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
