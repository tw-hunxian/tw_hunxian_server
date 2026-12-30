import { requireAdminAuth } from '@/lib/admin/auth'
import { MessageAdminError, addMessage } from '@/lib/admin/message'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/message/add
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  if (typeof body.title !== 'string' || !body.title) return fail('标题不能为空')
  if (typeof body.content !== 'string' || !body.content) return fail('内容不能为空')
  const isRelease = Number(body.is_release)
  if (!Number.isInteger(isRelease)) return fail('显示状态格式不正确')
  const weigh = Number(body.weigh)
  if (!Number.isInteger(weigh)) return fail('权重格式不正确')

  try {
    await addMessage({
      title: body.title,
      content: body.content,
      is_release: isRelease,
      weigh,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof MessageAdminError) return fail(e.message)
    console.error('[message/add]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
