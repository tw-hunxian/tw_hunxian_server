import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { BoundlessError, getBoundlessProgressBar } from '@/lib/client/boundless'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/boundless/progressBar — 对齐 BoundlessController::progressBar（可选登录算进度）
export async function GET(request: Request) {
  const boundlessId = Number(new URL(request.url).searchParams.get('boundless_id') ?? 0)
  if (!Number.isInteger(boundlessId) || boundlessId < 1) return fail('無限賞參數錯誤')

  let uid = 0
  try {
    uid = await requireLoginUid(request)
  } catch (error) {
    if (!(error instanceof ClientAuthError)) throw error
  }

  try {
    const data = await getBoundlessProgressBar(boundlessId, uid)
    return ok(data)
  } catch (error) {
    if (error instanceof BoundlessError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
