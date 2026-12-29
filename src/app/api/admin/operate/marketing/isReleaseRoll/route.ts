import { requireAdminAuth } from '@/lib/admin/auth'
import { isReleaseRoll, RollAdminError } from '@/lib/admin/roll-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/isReleaseRoll — 对齐 RollController::isReleaseRoll
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const rollId = Number(body.roll_id)
  if (!Number.isInteger(rollId) || rollId < 1) return fail('roll_id 不能为空')

  if (body.is_release === undefined || body.is_release === null || body.is_release === '') {
    return fail('显示状态不能为空')
  }
  const isRelease = Number(body.is_release)
  if (![0, 1].includes(isRelease)) return fail('显示状态不能为空')

  try {
    await isReleaseRoll(rollId, isRelease)
    return ok(null)
  } catch (e) {
    if (e instanceof RollAdminError) return fail(e.message)
    console.error('[isReleaseRoll]', e)
    return fail('操作失败')
  }
}
