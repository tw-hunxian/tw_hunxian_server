import { requireAdminAuth } from '@/lib/admin/auth'
import { MessageAdminError, delMessage } from '@/lib/admin/message'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/message/del — 物理删除
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const messageId = Number(body.message_id)
  if (!Number.isInteger(messageId) || messageId < 1) return fail('message_id 不能为空')

  try {
    await delMessage(messageId)
    return ok(null)
  } catch (e) {
    if (e instanceof MessageAdminError) return fail(e.message)
    console.error('[message/del]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
