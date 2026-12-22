import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { exchangeMonopolyPoints, MonopolyError } from '@/lib/client/monopoly'
import { readJsonBody } from '@/lib/client/request-body'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/monopoly/exchangePoints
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
  const num = Number(body.num)
  if (!Number.isInteger(num) || num < 1) return fail('數量參數錯誤')

  try {
    await exchangeMonopolyPoints(uid, num)
    return ok(null)
  }
  catch (error) {
    if (error instanceof MonopolyError) {
      console.error('[monopoly/exchangePoints]', error.message)
      return fail(error.message)
    }
    console.error('[monopoly/exchangePoints]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
