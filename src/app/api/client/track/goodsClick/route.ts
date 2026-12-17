import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { reportGoodsClick } from '@/lib/client/track'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (err) {
    if (err instanceof ClientAuthError) return fail(err.message, err.code, 401)
    throw err
  }

  let list: unknown
  try {
    list = await request.json()
  }
  catch {
    return fail('參數格式錯誤')
  }

  if (!Array.isArray(list) || list.length === 0) return fail('請上報至少一條點擊紀錄')

  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return fail('點擊參數格式錯誤')
    const row = item as Record<string, unknown>
    const playType = Number(row.play_type)
    const poolId = Number(row.pool_id)
    if (!Number.isInteger(playType) || !Number.isInteger(poolId)) return fail('玩法或賞池參數錯誤')
  }

  const res = await reportGoodsClick(list, uid)
  if (!res.ok) return fail(res.msg)
  return ok(null)
}
