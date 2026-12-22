import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { StagesError } from '@/lib/client/stages'
import { submitStagesOther } from '@/lib/client/stages-order'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/stages/submitOther — 第二关及以后扣通关票
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: { stages_barrier_id?: number, num?: number }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const stagesBarrierId = Number(body.stages_barrier_id ?? 0)
  const num = Number(body.num ?? 0)
  if (!Number.isInteger(stagesBarrierId) || stagesBarrierId < 1) return fail('關卡參數錯誤')
  if (!Number.isInteger(num) || num < 1 || num > 30) return fail('數量參數錯誤')

  try {
    const data = await submitStagesOther(uid, stagesBarrierId, num)
    return ok(data)
  }
  catch (error) {
    if (error instanceof StagesError) return fail(error.message)
    console.error('[stages/submitOther]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
