import { requireAdminAuth } from '@/lib/admin/auth'
import { getUserDropList } from '@/lib/admin/user-drop'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/user/info/getDrop — 对齐 UserController::getDrop（vip 下拉）
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  try {
    const data = await getUserDropList()
    return ok(data)
  }
  catch (error) {
    console.error('[user/info/getDrop]', error)
    return fail('操作失败')
  }
}
