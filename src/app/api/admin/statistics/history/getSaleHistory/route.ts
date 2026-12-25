import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getSaleHistory } from '@/lib/admin/pnl-history'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate || !endDate) {
    return fail('开始时间不能为空')
  }

  const code = (searchParams.get('code') || '').trim()
  const phone = (searchParams.get('phone') || '').trim()

  const data = await getSaleHistory({ code, phone, startDate, endDate })
  return ok(data)
}
