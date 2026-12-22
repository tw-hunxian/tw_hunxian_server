import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { MonopolyError, startMonopolyGame } from '@/lib/client/monopoly'
import { readJsonBody } from '@/lib/client/request-body'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/monopoly/startGame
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
  const currentGrid = Number(body.current_grid)
  if (!Number.isInteger(currentGrid) || currentGrid < 0) {
    console.error('[monopoly/startGame]', '格子參數錯誤', { current_grid: body.current_grid })
    return fail('格子參數錯誤')
  }

  try {
    const data = await startMonopolyGame(uid, currentGrid)
    return ok(data)
  }
  catch (error) {
    if (error instanceof MonopolyError) {
      console.error('[monopoly/startGame]', error.message) // 业务失败原因
      return fail(error.message)
    }
    console.error('[monopoly/startGame]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
