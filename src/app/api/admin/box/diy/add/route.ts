import { requireAdminAuth } from '@/lib/admin/auth'
import { addDiy, DiyAdminError } from '@/lib/admin/diy-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/diy/add — 对齐 DiyController::add
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const raw = body.goods_ids
  if (!Array.isArray(raw) || raw.length === 0) return fail('商品ID不能为空')
  const goodsIds: number[] = []
  for (const id of raw) {
    const n = Number(id)
    if (!Number.isInteger(n)) return fail('商品ID格式不正确')
    goodsIds.push(n)
  }

  try {
    await addDiy(goodsIds)
    return ok(null)
  } catch (e) {
    if (e instanceof DiyAdminError) return fail(e.message)
    console.error('[diy/add]', e)
    return fail('操作失败')
  }
}
