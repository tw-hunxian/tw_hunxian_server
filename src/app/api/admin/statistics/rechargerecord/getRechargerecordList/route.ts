import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getRechargerecordList } from '@/lib/admin/recharge-record'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const page = Math.max(1, Number(searchParams.get('page') || 1) || 1)
  const limit = Math.max(1, Number(searchParams.get('limit') || 20) || 20)
  const code = (searchParams.get('code') || '').trim()
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  const isPay = searchParams.get('is_pay')
  const payChannel = (searchParams.get('pay_channel') || '').trim()
  const issueInvoice = searchParams.get('issue_invoice')

  if (isPay !== null && isPay !== '' && ![0, 1].includes(Number(isPay))) {
    return fail('使用状态格式不正确')
  }
  if (issueInvoice !== null && issueInvoice !== '' && ![0, 1].includes(Number(issueInvoice))) {
    return fail('是否开票格式不正确')
  }

  const data = await getRechargerecordList(page, limit, {
    code,
    startDate,
    endDate,
    isPay: isPay === null || isPay === '' ? '' : Number(isPay),
    payChannel,
    issueInvoice: issueInvoice === null || issueInvoice === '' ? '' : Number(issueInvoice),
  })
  return ok(data)
}
