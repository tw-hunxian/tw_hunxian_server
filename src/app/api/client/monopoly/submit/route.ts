import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { MonopolyError, submitMonopolyBoundless } from '@/lib/client/monopoly'
import { readJsonBody } from '@/lib/client/request-body'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/monopoly/submit — 无限赏免费抽下单
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const body = await readJsonBody(request)
  const boundlessId = Number(body.boundless_id)
  const monopolyLogId = Number(body.monopoly_log_id)
  const num = Number(body.num)
  if (!Number.isInteger(boundlessId) || boundlessId < 1) return fail('無限賞參數錯誤')
  if (!Number.isInteger(monopolyLogId) || monopolyLogId < 1) return fail('遊戲記錄參數錯誤')
  if (!Number.isInteger(num) || num < 1 || num > 30) return fail('數量參數錯誤')

  try {
    const data = await submitMonopolyBoundless(uid, boundlessId, monopolyLogId, num)
    return ok(data)
  }
  catch (error) {
    if (error instanceof MonopolyError) {
      console.error('[monopoly/submit]', error.message)
      return fail(error.message)
    }
    console.error('[monopoly/submit]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
