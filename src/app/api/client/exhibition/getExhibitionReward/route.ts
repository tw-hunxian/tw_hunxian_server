import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { ExhibitionError, getExhibitionReward } from '@/lib/client/exhibition'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/exhibition/getExhibitionReward
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const sp = new URL(request.url).searchParams
  const exhibitionId = Number(sp.get('exhibition_id'))
  if (!Number.isInteger(exhibitionId) || exhibitionId < 1) return fail('展館參數錯誤')

  try {
    return ok(await getExhibitionReward(uid, exhibitionId))
  }
  catch (error) {
    if (error instanceof ExhibitionError) return fail(error.message)
    console.error('[exhibition/getExhibitionReward]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
