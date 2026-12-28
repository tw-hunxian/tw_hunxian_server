import { requireAdminAuth } from '@/lib/admin/auth'
import { computeProfit, StagesAdminError } from '@/lib/admin/stages-mutate'
import { parseBarrierList } from '@/lib/admin/stages-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/stages/computeProfit — 对齐 StagesController::computeProfit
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

  const barrierList = parseBarrierList(body.barrier_list)
  if (!barrierList) return fail('关卡列表格式不正确')

  try {
    const data = await computeProfit({ price, barrier_list: barrierList })
    return ok(data)
  } catch (e) {
    if (e instanceof StagesAdminError) return fail(e.message)
    console.error('[stages/computeProfit]', e)
    return fail('操作失败')
  }
}
