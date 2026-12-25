import { fail } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { buildGiftExcel, giftExcelFilename } from '@/lib/admin/gift-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const code = (searchParams.get('code') || '').trim()
  const goodName = (searchParams.get('name') || '').trim()
  const adminId = searchParams.get('admin_id') || ''
  const userIdentityRaw = searchParams.get('user_identity')
  const userIdentity = userIdentityRaw === null || userIdentityRaw === '' ? '' : Number(userIdentityRaw)
  if (userIdentity !== '' && ![0, 1, 2].includes(userIdentity as number)) {
    return fail('用户身份参数错误')
  }
  if (adminId && (!Number.isInteger(Number(adminId)) || Number(adminId) < 1)) {
    return fail('管理员参数错误')
  }

  const buffer = await buildGiftExcel({
    code,
    adminId,
    startDate,
    endDate,
    goodName,
    userIdentity: userIdentity === '' ? 0 : userIdentity,
  })
  const filename = giftExcelFilename(startDate, endDate)
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  })
}
