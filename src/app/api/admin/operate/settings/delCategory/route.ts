import { requireAdminAuth } from '@/lib/admin/auth'
import { BoxCategoryAdminError, delCategory } from '@/lib/admin/box-category'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/delCategory
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const categoryId = Number(body.category_id)
  if (!Number.isInteger(categoryId) || categoryId < 1) return fail('分类ID不能为空')

  try {
    await delCategory(categoryId)
    return ok(null)
  } catch (e) {
    if (e instanceof BoxCategoryAdminError) return fail(e.message)
    console.error('[delCategory]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
