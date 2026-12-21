import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { getVipLevelList } from '@/lib/client/vip'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/vip/getLevelList — 对齐 VipController::getLevelList（需登录）
export async function GET(request: Request) {
  try {
    await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  try {
    const list = await getVipLevelList()
    return ok(list)
  }
  catch {
    return fail('系統繁忙,請稍後重試')
  }
}
