import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { createRoll, RollCreateError } from '@/lib/client/roll'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/roll/create — 1:1 迁移自 RollController::create
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: Record<string, unknown>
  try {
    body = await request.json() as Record<string, unknown>
  }
  catch {
    return fail('參數有誤')
  }

  const title = String(body.title ?? '').trim()
  const startTime = String(body.start_time ?? '').trim()
  const endTime = String(body.end_time ?? '').trim()
  const attrType = Number(body.attr_type)
  const attrValue = String(body.attr_value ?? '')
  const desc = String(body.desc ?? '').trim()
  const orderPrize = typeof body.order_prize === 'string'
    ? body.order_prize
    : JSON.stringify(body.order_prize ?? '')

  if (!title) return fail('房間名稱不能為空')
  if (!startTime) return fail('開始時間不能為空')
  if (!endTime) return fail('結束時間不能為空')
  if (!Number.isInteger(attrType) || attrType < 1 || attrType > 2) return fail('房間類型有誤')
  if (!attrValue) return fail('參與條件不能為空')
  if (!desc) return fail('活動介紹不能為空')
  if (!orderPrize) return fail('賞品不能為空')

  const [user] = await db
    .select({
      avatar: mhUser.avatar,
      userIdentity: mhUser.userIdentity,
      vipLevel: mhUser.vipLevel,
    })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  if (!user) return fail('未找到用戶')

  try {
    await createRoll(uid, Number(user.userIdentity), Number(user.vipLevel), user.avatar, {
      title,
      start_time: startTime,
      end_time: endTime,
      attr_type: attrType,
      attr_value: attrValue,
      desc,
      order_prize: orderPrize,
    })
    return ok(null)
  }
  catch (error) {
    if (error instanceof RollCreateError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
