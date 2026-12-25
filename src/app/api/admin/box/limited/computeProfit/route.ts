import { requireAdminAuth } from '@/lib/admin/auth'
import { computeProfit, LimitedAdminError } from '@/lib/admin/limited-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/limited/computeProfit — 对齐 LimitedController::computeProfit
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

  const prizeList = body.prize_list
  if (!Array.isArray(prizeList) || prizeList.length === 0) return fail('赏品列表格式不正确')
  for (const p of prizeList) {
    const row = p as Record<string, unknown>
    if (!Number.isInteger(Number(row.goods_id)) || !Number.isInteger(Number(row.level)) || !Number.isInteger(Number(row.num))) {
      return fail('赏品列表格式不正确')
    }
  }

  try {
    const data = await computeProfit({
      price,
      discounts_rate: body.discounts_rate != null ? Number(body.discounts_rate) : undefined,
      global_data: Array.isArray(body.global_data) ? body.global_data as never : undefined,
      first_data: body.first_data && typeof body.first_data === 'object' ? body.first_data as never : undefined,
      pressure_data: body.pressure_data && typeof body.pressure_data === 'object' ? body.pressure_data as never : undefined,
      last_data: body.last_data && typeof body.last_data === 'object' ? body.last_data as never : undefined,
      prize_list: prizeList.map((p) => {
        const row = p as Record<string, unknown>
        return { goods_id: Number(row.goods_id), level: Number(row.level), num: Number(row.num) }
      }),
    })
    return ok(data)
  } catch (e) {
    if (e instanceof LimitedAdminError) return fail(e.message)
    console.error('[limited/computeProfit]', e)
    return fail('操作失败')
  }
}
