import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { listRechargeOptions, RechargeError } from '@/lib/client/recharge'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/recharge/getUserRechargeOPtions — 对齐 UserRechargeOptionsController::getUserRechargeOPtions
export async function GET(request: Request) {
  try {
    await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const sp = new URL(request.url).searchParams
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 20)

  if (!Number.isInteger(page) || page < 1) return fail('分頁參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 50) return fail('分頁參數錯誤')

  try {
    const data = await listRechargeOptions(page, pageSize)
    return ok(data)
  }
  catch (error) {
    if (error instanceof RechargeError) return fail(error.message)
    console.error('[recharge/getUserRechargeOPtions]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
