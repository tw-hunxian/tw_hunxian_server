import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getWishExhibitionList } from '@/lib/client/wish-exhibition'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/wishExhibition/getList — 对齐 WishExhibitionController::getList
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
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 10)
  const sourceId = Number(sp.get('source_id') ?? 0)
  const masterId = Number(sp.get('master_id') ?? 0)
  const statusRaw = sp.get('status')
  const status = statusRaw === null || statusRaw === '' ? NaN : Number(statusRaw)

  if (!Number.isInteger(page) || page < 1) return fail('分頁參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 1) return fail('分頁參數錯誤')
  if (sourceId && ![1, 2, 5].includes(sourceId)) return fail('參數錯誤')
  if (masterId && (!Number.isInteger(masterId) || masterId < 1)) return fail('參數錯誤')
  if (![0, 1, 2].includes(status)) return fail('狀態參數錯誤')

  try {
    const data = await getWishExhibitionList({
      uid,
      status,
      page,
      pageSize,
      sourceId,
      masterId,
    })
    return ok(data)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
