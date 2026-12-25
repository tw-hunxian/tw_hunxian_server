import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { boxPlayStatistics } from '@/lib/admin/boxplay-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const playType = Number(searchParams.get('play_type') || 1)
  if (!Number.isInteger(playType) || playType < 1 || playType > 8) {
    return fail('玩法类型参数错误')
  }

  const code = (searchParams.get('code') || '').trim()
  const data = await boxPlayStatistics({ playType, startDate, endDate, code })
  return ok(data)
}
