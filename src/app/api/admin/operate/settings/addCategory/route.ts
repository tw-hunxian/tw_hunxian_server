import { requireAdminAuth } from '@/lib/admin/auth'
import { BoxCategoryAdminError, addCategory } from '@/lib/admin/box-category'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/addCategory
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const pid = Number(body.pid)
  if (!Number.isInteger(pid)) return fail('请选择所属玩法')
  if (typeof body.name !== 'string' || !body.name.trim()) return fail('名称不能为空')
  if (body.status != null && body.status !== '' && ![0, 1].includes(Number(body.status))) {
    return fail('状态格式不正确')
  }
  if (body.weigh != null && body.weigh !== '' && !Number.isInteger(Number(body.weigh))) {
    return fail('权重格式不正确')
  }
  if (body.icon_str != null && typeof body.icon_str !== 'string') return fail('图标格式不正确')

  try {
    await addCategory({
      pid,
      name: body.name,
      status: body.status == null || body.status === '' ? 0 : Number(body.status),
      weigh: body.weigh == null || body.weigh === '' ? 0 : Number(body.weigh),
      icon_str: typeof body.icon_str === 'string' ? body.icon_str : '',
    })
    return ok(null)
  } catch (e) {
    if (e instanceof BoxCategoryAdminError) return fail(e.message)
    console.error('[addCategory]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
