import { requireAdminAuth } from '@/lib/admin/auth'
import { getMessageList } from '@/lib/admin/message'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/message/lists — 对齐 MessageController::lists
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && !Number.isInteger(page)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('分页长度格式有误')

  const title = searchParams.get('title')
  if (title != null && typeof title !== 'string') return fail('标题格式不正确')

  const data = await getMessageList({ page, limit, title: title ?? '' })
  return ok(data)
}
