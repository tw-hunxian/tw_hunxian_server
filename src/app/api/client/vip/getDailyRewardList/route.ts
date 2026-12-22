import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getDailyRewardList, VipDailyError } from '@/lib/client/vip-daily'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/vip/getDailyRewardList
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  try {
    const [user] = await db.select({ vipLevel: mhUser.vipLevel }).from(mhUser).where(eq(mhUser.uid, uid)).limit(1)
    if (!user) return fail('用戶不存在')
    return ok(await getDailyRewardList(uid, Number(user.vipLevel ?? 0)))
  }
  catch (error) {
    if (error instanceof VipDailyError) return fail(error.message)
    console.error('[vip/getDailyRewardList]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
