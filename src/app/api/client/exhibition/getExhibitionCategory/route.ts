import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { ExhibitionError, getExhibitionCategory } from '@/lib/client/exhibition'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/exhibition/getExhibitionCategory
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
  const isAll = Number(sp.get('is_all') ?? 0)
  if (![0, 1].includes(isAll)) return fail('參數錯誤')

  try {
    return ok(await getExhibitionCategory(uid, isAll))
  }
  catch (error) {
    if (error instanceof ExhibitionError) return fail(error.message)
    console.error('[exhibition/getExhibitionCategory]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
