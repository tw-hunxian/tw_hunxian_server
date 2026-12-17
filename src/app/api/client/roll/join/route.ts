import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { joinRoll, RollJoinError } from '@/lib/client/roll'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/roll/join — 1:1 迁移自 RollController::join
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { roll_id?: number, password?: string }
  try {
    body = await request.json() as { roll_id?: number, password?: string }
  }
  catch {
    return fail('參數錯誤')
  }

  const rollId = Number(body.roll_id ?? 0)
  const password = body.password !== undefined ? String(body.password) : ''
  if (!Number.isInteger(rollId) || rollId < 1) return fail('roll房格式有誤')

  try {
    const data = await joinRoll(uid, rollId, password)
    return ok(data)
  }
  catch (error) {
    if (error instanceof RollJoinError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
