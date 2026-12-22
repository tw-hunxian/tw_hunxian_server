import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { DiyError, getDiyOrderList } from '@/lib/client/diy'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/diy/orderList — 对齐 DiyController::orderList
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
  const action = Number(sp.get('action') ?? 0)
  const scale = Number(sp.get('scale') ?? 0)

  if (!Number.isInteger(page) || page < 1) return fail('分頁參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 50) return fail('分頁參數錯誤')
  if (![0, 1].includes(action)) return fail('參數錯誤')
  if (!Number.isInteger(scale) || scale < 0) return fail('參數錯誤')

  try {
    const data = await getDiyOrderList({ page, pageSize, action, uid, scale })
    return ok(data)
  }
  catch (error) {
    if (error instanceof DiyError) return fail(error.message)
    console.error('[diy/orderList]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
