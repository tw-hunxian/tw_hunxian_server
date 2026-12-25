import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getSoulOrderSta } from '@/lib/admin/recharge-record'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const code = (searchParams.get('code') || '').trim()
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  const isPay = searchParams.get('is_pay')

  if (isPay !== null && isPay !== '' && ![0, 1].includes(Number(isPay))) {
    return fail('使用状态格式不正确')
  }

  const data = await getSoulOrderSta({
    code,
    startDate,
    endDate,
    isPay: isPay === null || isPay === '' ? '' : Number(isPay),
  })
  return ok(data)
}
