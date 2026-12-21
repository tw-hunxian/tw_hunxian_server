import { BoundlessError, getBoundlessProgressBar } from '@/lib/client/boundless'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/boundless/progressBar — 对齐 BoundlessController::progressBar（活动表缺失时简化）
export async function GET(request: Request) {
  const boundlessId = Number(new URL(request.url).searchParams.get('boundless_id') ?? 0)
  if (!Number.isInteger(boundlessId) || boundlessId < 1) return fail('無限賞參數錯誤')

  try {
    const data = await getBoundlessProgressBar(boundlessId)
    return ok(data)
  } catch (error) {
    if (error instanceof BoundlessError) return fail(error.message)
    return fail('系統繁忙,請稍後重試')
  }
}
