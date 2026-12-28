import { requireAdminAuth } from '@/lib/admin/auth'
import { getWinningRecord, TouchAdminError } from '@/lib/admin/touch-list'
import { TOUCH_NAME } from '@/lib/admin/touch-shared'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/touch/winningRecord — 对齐 TouchController::winningRecord
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const touchId = Number(searchParams.get('touch_id'))
  if (!Number.isInteger(touchId) || touchId < 1) return fail(`${TOUCH_NAME} ID格式不正确`)

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (!Number.isInteger(page)) return fail('分页格式有误')
  if (!Number.isInteger(limit)) return fail('分页长度格式有误')

  const uidRaw = searchParams.get('uid')
  const uid = uidRaw == null || uidRaw === '' ? 0 : Number(uidRaw)
  if (uidRaw != null && uidRaw !== '' && !Number.isInteger(uid)) return fail('用户ID格式不正确')

  const code = searchParams.get('code') ?? ''
  const nickname = searchParams.get('nickname') ?? ''
  const touchNumRaw = searchParams.get('touch_num')
  const touchNum = touchNumRaw == null || touchNumRaw === '' ? -1 : Number(touchNumRaw)
  if (touchNumRaw != null && touchNumRaw !== '' && !Number.isInteger(touchNum)) return fail('参数有误')

  const goodsName = searchParams.get('goods_name') ?? ''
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
      touchId,
      page,
      limit,
      uid,
      code,
      nickname,
      touchNum,
      goodsName,
      userIdentity,
      startTime,
      endTime,
    })
    return ok(data)
  } catch (e) {
    if (e instanceof TouchAdminError) return fail(e.message)
    console.error('[touch/winningRecord]', e)
    return fail('操作失败')
  }
}
