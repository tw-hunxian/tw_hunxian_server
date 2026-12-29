import { requireAdminAuth } from '@/lib/admin/auth'
import { getWishReceiveRecord, WishExhibitionAdminError } from '@/lib/admin/wish-exhibition-admin'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getWishReceiveRecord
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const wishExhibitionId = Number(searchParams.get('wish_exhibition_id'))
  if (!Number.isInteger(wishExhibitionId) || wishExhibitionId < 1) return fail('展馆ID格式有误')

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 10 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && (!Number.isInteger(page) || page < 1)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && (!Number.isInteger(limit) || limit < 1)) return fail('分页长度格式有误')

  const code = searchParams.get('code')
  if (code != null && typeof code !== 'string') return fail('用户编号格式不正确')
  const startDate = searchParams.get('start_date')
  const endDate = searchParams.get('end_date')
  if (startDate != null && startDate !== '' && Number.isNaN(Date.parse(startDate))) return fail('开始日期格式有误')
  if (endDate != null && endDate !== '' && Number.isNaN(Date.parse(endDate))) return fail('结束日期格式有误')

  const identityRaw = searchParams.get('user_identity')
  let userIdentity = -1
  if (identityRaw != null && identityRaw !== '') {
    userIdentity = Number(identityRaw)
    if (![0, 1, 2].includes(userIdentity)) return fail('user_identity 不能为空')
  }

  try {
    const data = await getWishReceiveRecord({
      wish_exhibition_id: wishExhibitionId,
      page,
      limit,
      code: code ?? '',
      user_identity: userIdentity,
      start_date: startDate ?? '',
      end_date: endDate ?? '',
    })
    return ok(data)
  } catch (e) {
    if (e instanceof WishExhibitionAdminError) return fail(e.message)
    console.error('[getWishReceiveRecord]', e)
    return fail('失敗')
  }
}
