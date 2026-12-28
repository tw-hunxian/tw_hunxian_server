import { requireAdminAuth } from '@/lib/admin/auth'
import { getWinningRecord, CasingAdminError } from '@/lib/admin/casing-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/casing/winningRecord — 对齐 CasingController::winningRecord
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const casingId = Number(searchParams.get('casing_id'))
  if (!Number.isInteger(casingId) || casingId < 1) return fail('箱子赏 ID格式不正确')

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (!Number.isInteger(page)) return fail('分页格式有误')
  if (!Number.isInteger(limit)) return fail('分页长度格式有误')

  const uidRaw = searchParams.get('uid')
  const uid = uidRaw == null || uidRaw === '' ? 0 : Number(uidRaw)
  if (uidRaw != null && uidRaw !== '' && !Number.isInteger(uid)) return fail('参数有误')

  const nickname = searchParams.get('nickname') ?? ''

  const levelRaw = searchParams.get('level')
  const level = levelRaw == null || levelRaw === '' ? 0 : Number(levelRaw)
  if (levelRaw != null && levelRaw !== '' && !Number.isInteger(level)) return fail('参数有误')

  const boxLevelRaw = searchParams.get('box_level')
  const boxLevel = boxLevelRaw == null || boxLevelRaw === '' ? 0 : Number(boxLevelRaw)
  if (boxLevelRaw != null && boxLevelRaw !== '' && !Number.isInteger(boxLevel)) return fail('参数有误')

  const goodsName = searchParams.get('goods_name') ?? ''
  const code = searchParams.get('code') ?? ''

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
      casingId,
      page,
      limit,
      uid,
      nickname,
      level,
      boxLevel,
      goodsName,
      code,
      userIdentity,
      startTime,
      endTime,
    })
    return ok(data)
  } catch (e) {
    if (e instanceof CasingAdminError) return fail(e.message)
    console.error('[casing/winningRecord]', e)
    return fail('操作失败')
  }
}
