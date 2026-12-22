import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { initMonopolyGame, MonopolyError } from '@/lib/client/monopoly'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/monopoly/initGame
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  try {
    const data = await initMonopolyGame(uid)
    return ok(data)
  }
  catch (error) {
    if (error instanceof MonopolyError) {
      console.error('[monopoly/initGame]', error.message)
      return fail(error.message)
    }
    console.error('[monopoly/initGame]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
