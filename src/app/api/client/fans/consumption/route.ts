import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { FansError, getFansConsumption } from '@/lib/client/fans'
import { logApiError } from '@/lib/common/api-error-log'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/fans/consumption — 1:1 迁移自 FansController::fansConsumption
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page') || 1) || 1)
  const pageSizeRaw = Number(url.searchParams.get('page_size') || 20) || 20
  const pageSize = Math.min(50, Math.max(10, pageSizeRaw))
  const code = url.searchParams.get('code')?.trim() || ''
  const startDate = url.searchParams.get('start_date')?.trim() || ''
  const endDate = url.searchParams.get('end_date')?.trim() || ''

  try {
    const [user] = await db.select({ userIdentity: mhUser.userIdentity }).from(mhUser).where(eq(mhUser.uid, uid)).limit(1)
    if (!user) return fail('用戶不存在')
    const data = await getFansConsumption(uid, user.userIdentity, {
      page,
      pageSize,
      code: code || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    })
    return ok(data)
  }
  catch (error) {
    if (error instanceof FansError) return fail(error.message)
    await logApiError({ route: '/api/client/fans/consumption', error })
    return fail('系統繁忙,請稍後重試')
  }
}
