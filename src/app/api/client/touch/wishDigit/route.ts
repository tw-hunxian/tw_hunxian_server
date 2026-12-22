import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhOrder } from '@/db/schema'
import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { TouchError, getTouchWishConfig } from '@/lib/client/touch'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

const IS_PAY_YES = 1

// GET /api/client/touch/wishDigit — 对齐 TouchController::wishDigit
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const orderId = Number(new URL(request.url).searchParams.get('order_id') ?? 0)
  if (!Number.isInteger(orderId) || orderId < 1) return fail('訂單參數錯誤')

  try {
    const [order] = await db
      .select({ orderId: mhOrder.orderId, uid: mhOrder.uid, isPay: mhOrder.isPay })
      .from(mhOrder)
      .where(and(eq(mhOrder.orderId, orderId), eq(mhOrder.uid, uid)))
      .limit(1)
    if (!order) throw new TouchError('訂單未找到')
    if (order.isPay !== IS_PAY_YES) throw new TouchError('訂單未支付')

    const data = await getTouchWishConfig()
    return ok(data)
  }
  catch (error) {
    if (error instanceof TouchError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
