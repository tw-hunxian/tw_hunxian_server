import { requireAdminAuth } from '@/lib/admin/auth'
import { getSeasonRewardReceiveList } from '@/lib/admin/season-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/seasonRewardReceiveList — 对齐 SeasonController::seasonRewardReceiveList
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const seasonId = Number(searchParams.get('season_id'))
  if (!Number.isInteger(seasonId) || seasonId < 1) return fail('赛季ID格式有误')

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (pageRaw != null && pageRaw !== '' && !Number.isInteger(page)) return fail('分页格式有误')
  if (limitRaw != null && limitRaw !== '' && !Number.isInteger(limit)) return fail('分页长度格式有误')

  const uidRaw = searchParams.get('uid')
  let uid = 0
  if (uidRaw != null && uidRaw !== '') {
    uid = Number(uidRaw)
    if (!Number.isInteger(uid) || uid < 0) return fail('用户ID格式有误')
  }

  const phone = searchParams.get('phone') ?? ''
  if (phone && !/^1[3-9]\d{9}$/.test(phone)) return fail('手机号格式有误')

  const data = await getSeasonRewardReceiveList({
    seasonId,
    page,
    limit,
    uid,
    code: searchParams.get('code') ?? '',
    phone,
    nickname: searchParams.get('nickname') ?? '',
  })
  return ok(data)
}
