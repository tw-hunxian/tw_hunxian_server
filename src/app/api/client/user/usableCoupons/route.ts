import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { listUsableCoupons, UserCouponError } from '@/lib/client/user-coupons'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/user/usableCoupons — 对齐 UserController::usableCoupons（本批 source_id=2/8）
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
  const pageSize = Number(sp.get('page_size') ?? 20)
  const sourceId = Number(sp.get('source_id') ?? 0)
  const id = Number(sp.get('id') ?? 0)
  const num = Number(sp.get('num') ?? 0)

  if (![2, 8].includes(sourceId)) return fail('來源參數錯誤')
  if (!Number.isInteger(id) || id < 1) return fail('玩法參數錯誤')
  if (!Number.isInteger(num) || num < 1) return fail('數量參數錯誤')

  try {
    const data = await listUsableCoupons({ uid, sourceId, id, num, page, pageSize })
    return ok(data)
  }
  catch (error) {
    if (error instanceof UserCouponError) return fail(error.message)
    console.error('[user/usableCoupons]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
