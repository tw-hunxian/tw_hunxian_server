import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { TouchError, dispel } from '@/lib/client/touch'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/touch/dispel — 对齐 TouchController::dispel
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { a_id?: number, b_id?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const aId = Number(body.a_id ?? 0)
  const bId = Number(body.b_id ?? 0)
  if (!Number.isInteger(aId) || aId < 1) return fail('參數錯誤')
  if (!Number.isInteger(bId) || bId < 1) return fail('參數錯誤')
  if (aId === bId) return fail('非法請求')

  try {
    const data = await dispel(uid, aId, bId)
    return ok(data)
  }
  catch (error) {
    if (error instanceof TouchError) return fail(error.message)
    console.error('[touch/dispel]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
