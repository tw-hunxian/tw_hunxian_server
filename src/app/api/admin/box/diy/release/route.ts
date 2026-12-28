import { requireAdminAuth } from '@/lib/admin/auth'
import { releaseDiy, DiyAdminError } from '@/lib/admin/diy-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/diy/release — 对齐 DiyController::release
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const diyId = Number(body.diy_id)
  if (!Number.isInteger(diyId) || diyId < 1) return fail('DIY赏 ID格式不正确')

  try {
    await releaseDiy(diyId)
    return ok(null)
  } catch (e) {
    if (e instanceof DiyAdminError) return fail(e.message)
    console.error('[diy/release]', e)
    return fail('操作失败')
  }
}
