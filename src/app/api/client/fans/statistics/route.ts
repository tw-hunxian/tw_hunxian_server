import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { FansError, getFansStatistics } from '@/lib/client/fans'
import { logApiError } from '@/lib/common/api-error-log'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/fans/statistics — 1:1 迁移自 FansController::fansStatistics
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
    const [user] = await db.select({ userIdentity: mhUser.userIdentity }).from(mhUser).where(eq(mhUser.uid, uid)).limit(1)
    if (!user) return fail('用戶不存在')
    const data = await getFansStatistics(uid, user.userIdentity)
    return ok(data)
  }
  catch (error) {
    if (error instanceof FansError) return fail(error.message)
    await logApiError({ route: '/api/client/fans/statistics', error })
    return fail('系統繁忙,請稍後重試')
  }
}
