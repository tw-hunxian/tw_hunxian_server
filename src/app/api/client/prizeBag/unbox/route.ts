import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { PrizeBagUnboxError, unboxCasingBox } from '@/lib/client/prize-bag-unbox'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/prizeBag/unbox — 箱中箱嵌套箱拆箱
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { casing_box_id?: number, num?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const casingBoxId = Number(body.casing_box_id ?? 0)
  const num = Number(body.num ?? 0)

  try {
    const data = await unboxCasingBox(uid, casingBoxId, num)
    return ok(data)
  }
  catch (error) {
    if (error instanceof PrizeBagUnboxError) {
      console.error('[prizeBag/unbox]', error.message)
      return fail(error.message)
    }
    console.error('[prizeBag/unbox]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
