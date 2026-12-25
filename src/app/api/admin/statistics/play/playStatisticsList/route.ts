import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { playStatisticsList } from '@/lib/admin/play-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const page = Math.max(1, Number(searchParams.get('page') || 1) || 1)
  const limit = Math.max(1, Number(searchParams.get('limit') || 10) || 10)
  const code = (searchParams.get('code') || '').trim()

  const data = await playStatisticsList(page, limit, { code, startDate, endDate })
  return ok(data)
}
