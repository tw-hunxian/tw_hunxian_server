import { fail } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { giveExcelFilename, outBoxCoinGiveRecordExcel, outGiveRecordExcel } from '@/lib/admin/give-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const code = (searchParams.get('code') || '').trim()
  const coinType = Number(searchParams.get('coin_type') || 1)
  if (![1, 3].includes(coinType)) return fail('参数错误')
  const adminId = searchParams.get('admin_id') || ''
  if (adminId && (!Number.isInteger(Number(adminId)) || Number(adminId) < 1)) {
    return fail('管理员参数错误')
  }

  const f = { code, adminId, startDate, endDate }
  const buffer = coinType === 3 ? await outBoxCoinGiveRecordExcel(f) : await outGiveRecordExcel(f)
  const filename = giveExcelFilename(startDate, endDate, 'GiveRecord')
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  })
}
