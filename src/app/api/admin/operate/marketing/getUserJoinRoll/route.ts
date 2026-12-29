import { requireAdminAuth } from '@/lib/admin/auth'
import { getUserJoinRoll } from '@/lib/admin/roll-list'
import { assertRollExists, RollAdminError } from '@/lib/admin/roll-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getUserJoinRoll — 对齐 RollController::getUserJoinRoll
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const rollId = Number(searchParams.get('roll_id'))
  if (!Number.isInteger(rollId) || rollId < 1) return fail('roll_id 不能为空')

  const userCode = searchParams.get('user_code') ?? ''
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 10 : Number(limitRaw)
  if (!Number.isInteger(page) || page < 1) return fail('分页格式有误')
  if (!Number.isInteger(limit) || limit < 1) return fail('分页长度格式有误')

  try {
    await assertRollExists(rollId)
    const data = await getUserJoinRoll({ page, limit, rollId, userCode })
    return ok(data)
  } catch (e) {
    if (e instanceof RollAdminError) return fail(e.message)
    console.error('[getUserJoinRoll]', e)
    return fail('操作失败')
  }
}
