import { fail } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { outPlayExcel, playExcelFilename } from '@/lib/admin/play-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const code = (searchParams.get('code') || '').trim()
  const buffer = await outPlayExcel({ code, startDate, endDate })
  const filename = playExcelFilename(startDate, endDate)
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  })
}
