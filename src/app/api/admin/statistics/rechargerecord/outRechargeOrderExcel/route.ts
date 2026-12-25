import { fail } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { buildRechargeOrderExcel, rechargeExcelFilename } from '@/lib/admin/recharge-record'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const code = (searchParams.get('code') || '').trim()
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  const isPay = searchParams.get('is_pay')
  const payChannel = (searchParams.get('pay_channel') || '').trim()
  const issueInvoice = searchParams.get('issue_invoice')

  if (isPay !== null && isPay !== '' && ![0, 1].includes(Number(isPay))) {
    return fail('支付状态格式不正确')
  }
  if (issueInvoice !== null && issueInvoice !== '' && ![0, 1].includes(Number(issueInvoice))) {
    return fail('是否开票格式不正确')
  }

  const buffer = await buildRechargeOrderExcel({
    code,
    startDate,
    endDate,
    isPay: isPay === null || isPay === '' ? '' : Number(isPay),
    payChannel,
    issueInvoice: issueInvoice === null || issueInvoice === '' ? '' : Number(issueInvoice),
  })
  const filename = rechargeExcelFilename(startDate, endDate)
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  })
}
