import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { listUserCoupons, UserCouponError } from '@/lib/client/user-coupons'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/user/userCoupons — 1:1 迁移自 UserController::userCoupons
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
  const status = Number(sp.get('status') ?? 0)

  if (!Number.isInteger(page) || page < 1) return fail('分頁參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 50) return fail('分頁參數錯誤')
  if (!Number.isInteger(status) || status < 0 || status > 2) return fail('狀態參數錯誤')

  try {
    const data = await listUserCoupons({ uid, status, page, pageSize })
    return ok(data)
  }
  catch (error) {
    if (error instanceof UserCouponError) return fail(error.message)
    console.error('[user/userCoupons]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
