import { requireAdminAuth } from '@/lib/admin/auth'
import { GoodsCategoryAdminError, addGoodsCategory } from '@/lib/admin/goods-category'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/addGoodsCategory
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  if (typeof body.name !== 'string' || !body.name.trim()) return fail('名称不能为空')
  if (body.status != null && body.status !== '' && ![0, 1].includes(Number(body.status))) {
    return fail('状态格式不正确')
  }
  if (body.weigh != null && body.weigh !== '' && !Number.isInteger(Number(body.weigh))) {
    return fail('权重格式不正确')
  }

  try {
    await addGoodsCategory({
      name: body.name,
      status: body.status == null || body.status === '' ? 0 : Number(body.status),
      weigh: body.weigh == null || body.weigh === '' ? 0 : Number(body.weigh),
    })
    return ok(null)
  } catch (e) {
    if (e instanceof GoodsCategoryAdminError) return fail(e.message)
    console.error('[addGoodsCategory]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
