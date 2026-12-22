import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { CasingError, getCasingDetail } from '@/lib/client/casing'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/casing/detail — 对齐 CasingController::detail（免登录；登录可读免费抽）
export async function GET(request: Request) {
  const casingId = Number(new URL(request.url).searchParams.get('casing_id') ?? 0)
  if (!Number.isInteger(casingId) || casingId < 1) return fail('盒中盒參數錯誤')

  let uid = 0
  try {
    uid = await requireLoginUid(request)
  } catch (error) {
    if (!(error instanceof ClientAuthError)) throw error
  }

  try {
    const data = await getCasingDetail(casingId, uid)
    return ok(data)
  } catch (error) {
    if (error instanceof CasingError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
