import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { readJsonBody } from '@/lib/client/request-body'
import { listUsdtJuOrders } from '@/lib/client/usdt-order'
import { logApiError } from '@/lib/common/api-error-log'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/user/getUsdtUnpaidJuOrders — 旧 PHP 无路由；按前端契约反推（JU 前缀储值单）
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
  const page = Math.max(1, Number(body.page || 1) || 1)
  const pageSizeRaw = Number(body.page_size || 20) || 20
  const pageSize = Math.min(50, Math.max(1, pageSizeRaw))

  try {
    const data = await listUsdtJuOrders(uid, page, pageSize)
    return ok(data)
  }
  catch (error) {
    await logApiError({ route: '/api/client/user/getUsdtUnpaidJuOrders', error })
    return fail('系統繁忙,請稍後重試')
  }
}
