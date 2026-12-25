import { requireAdminAuth } from '@/lib/admin/auth'
import { getUserList } from '@/lib/admin/user-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/user/info/getUserList — 赠送弹窗用户筛选
export async function GET(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 10 : Number(limitRaw)
  if (!Number.isInteger(page) || page < 1) return fail('分页格式有误')
  if (!Number.isInteger(limit) || limit < 1) return fail('分页长度格式有误')

  const uidRaw = searchParams.get('uid')
  let uid: number | undefined
  if (uidRaw != null && uidRaw !== '') {
    uid = Number(uidRaw)
    if (!Number.isInteger(uid) || uid < 1) return fail('用户ID格式有误')
  }

  const code = (searchParams.get('code') || '').trim()
  const nickname = (searchParams.get('nickname') || '').trim()
  const phone = (searchParams.get('phone') || '').trim()

  try {
    const data = await getUserList({ page, limit, uid, code, nickname, phone })
    return ok(data)
  } catch (error) {
    console.error('[user/info/getUserList]', error)
    return fail('操作失败')
  }
}
