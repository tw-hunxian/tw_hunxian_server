import { requireAdminAuth } from '@/lib/admin/auth'
import { computeProfit, KingAdminError } from '@/lib/admin/king-mutate'
import { parsePrizeList } from '@/lib/admin/king-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/king/computeProfit — 对齐 KingController::computeProfit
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

  const commissionRate = Number(body.commission_rate)
  if (!Number.isInteger(commissionRate)) return fail('佣金比例格式不正确')

  const prizeList = parsePrizeList(body.prize_list)
  if (!prizeList) return fail('赏品列表格式不正确')

  try {
    const data = await computeProfit({
      price,
      discounts_rate: body.discounts_rate != null ? Number(body.discounts_rate) : undefined,
      commission_rate: commissionRate,
      prize_list: prizeList,
    })
    return ok(data)
  } catch (e) {
    if (e instanceof KingAdminError) return fail(e.message)
    console.error('[king/computeProfit]', e)
    return fail('操作失败')
  }
}
