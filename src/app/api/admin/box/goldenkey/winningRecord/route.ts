import { requireAdminAuth } from '@/lib/admin/auth'
import { getWinningRecord, GoldenkeyAdminError } from '@/lib/admin/goldenkey-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/goldenkey/winningRecord — 对齐 GoldenkeyController::winningRecord
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const goldenkeyId = Number(searchParams.get('goldenkey_id'))
  if (!Number.isInteger(goldenkeyId) || goldenkeyId < 1) return fail('钥匙赏 ID格式不正确')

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
  const levelRaw = searchParams.get('level')
  const level = levelRaw == null || levelRaw === '' ? 0 : Number(levelRaw)
  if (levelRaw != null && levelRaw !== '' && !Number.isInteger(level)) return fail('参数有误')

  const goodsName = searchParams.get('goods_name') ?? ''
  const isUpRaw = searchParams.get('is_up')
  const isUp = isUpRaw == null || isUpRaw === '' ? 0 : Number(isUpRaw)
  if (isUpRaw != null && isUpRaw !== '' && !Number.isInteger(isUp)) return fail('参数有误')

  try {
    const data = await getWinningRecord({
      goldenkeyId,
      page,
      limit,
      uid,
      code,
      nickname,
      level,
      goodsName,
      isUp,
    })
    return ok(data)
  } catch (e) {
    if (e instanceof GoldenkeyAdminError) return fail(e.message)
    console.error('[goldenkey/winningRecord]', e)
    return fail('操作失败')
  }
}
