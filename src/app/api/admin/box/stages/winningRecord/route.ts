import { requireAdminAuth } from '@/lib/admin/auth'
import { getWinningRecord, StagesAdminError } from '@/lib/admin/stages-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/stages/winningRecord — 对齐 StagesController::winningRecord
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const stagesId = Number(searchParams.get('stages_id'))
  if (!Number.isInteger(stagesId) || stagesId < 1) return fail('闯关 ID格式不正确')

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (!Number.isInteger(page)) return fail('分页格式有误')
  if (!Number.isInteger(limit)) return fail('分页长度格式有误')

  const levelRaw = searchParams.get('level')
  const level = levelRaw == null || levelRaw === '' ? 0 : Number(levelRaw)
  if (levelRaw != null && levelRaw !== '' && !Number.isInteger(level)) return fail('参数有误')

  const goodsName = searchParams.get('goods_name') ?? ''
  const code = searchParams.get('code') ?? ''
  const barrierNumRaw = searchParams.get('barrier_num')
  const barrierNum = barrierNumRaw == null || barrierNumRaw === '' ? 0 : Number(barrierNumRaw)
  if (barrierNumRaw != null && barrierNumRaw !== '' && !Number.isInteger(barrierNum)) return fail('参数有误')

  const userIdentityRaw = searchParams.get('user_identity')
  let userIdentity: number | null = null
  if (userIdentityRaw != null && userIdentityRaw !== '') {
    if (!Number.isInteger(Number(userIdentityRaw))) return fail('参数有误')
    userIdentity = Number(userIdentityRaw)
  }

  const startTime = searchParams.get('start_time') ?? ''
  const endTime = searchParams.get('end_time') ?? ''
  if (startTime && Number.isNaN(Date.parse(startTime))) return fail('开始日期格式有误')
  if (endTime && Number.isNaN(Date.parse(endTime))) return fail('结束日期格式有误')

  try {
    const data = await getWinningRecord({
      stagesId,
      page,
      limit,
      level,
      goodsName,
      code,
      barrierNum,
      userIdentity,
      startTime,
      endTime,
    })
    return ok(data)
  } catch (e) {
    if (e instanceof StagesAdminError) return fail(e.message)
    console.error('[stages/winningRecord]', e)
    return fail('操作失败')
  }
}
