import { requireAdminAuth } from '@/lib/admin/auth'
import { computeProfit, GoldenkeyAdminError } from '@/lib/admin/goldenkey-mutate'
import { parsePrizeList } from '@/lib/admin/goldenkey-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/goldenkey/computeProfit — 对齐 GoldenkeyController::computeProfit
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const price = Number(body.price)
  if (!Number.isInteger(price)) return fail('售价格式不正确')

  const prizeList = parsePrizeList(body.prize_list)
  if (!prizeList) return fail('赏品列表格式不正确')

  try {
    const data = await computeProfit({
      price,
      discounts_rate: body.discounts_rate != null ? Number(body.discounts_rate) : undefined,
      prize_list: prizeList,
    })
    return ok(data)
  } catch (e) {
    if (e instanceof GoldenkeyAdminError) return fail(e.message)
    console.error('[goldenkey/computeProfit]', e)
    return fail('操作失败')
  }
}
