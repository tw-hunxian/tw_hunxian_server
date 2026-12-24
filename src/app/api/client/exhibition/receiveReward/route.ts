import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { ExhibitionError, receiveReward } from '@/lib/client/exhibition'
import { readJsonBody } from '@/lib/client/request-body'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/exhibition/receiveReward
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
  const exhibitionId = Number(body.exhibition_id)
  if (!Number.isInteger(exhibitionId) || exhibitionId < 1) return fail('展館參數錯誤')

  try {
    await receiveReward(uid, exhibitionId)
    return ok(null)
  }
  catch (error) {
    if (error instanceof ExhibitionError) return fail(error.message)
    console.error('[exhibition/receiveReward]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
