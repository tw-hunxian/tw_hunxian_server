import { fail } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { buildPnlExcel, pnlExcelFilename } from '@/lib/admin/pnl'

const SORT_FIELDS = new Set([
  'mall_sum_price',
  'cash_sum_price',
  'total_price',
  'total_profit',
  'recharge_integral',
  'sum_integral',
])

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate || !endDate) {
    return fail('开始时间不能为空')
  }

  const uidRaw = (searchParams.get('uid') || '').trim()
  const uid = uidRaw ? Number(uidRaw) : ''
  if (uidRaw && (!Number.isInteger(uid) || (uid as number) < 1)) {
    return fail('uid 参数错误')
  }

  const code = (searchParams.get('code') || '').trim()
  const phone = (searchParams.get('phone') || '').trim()

  const userIdentityRaw = searchParams.get('user_identity')
  const userIdentity = userIdentityRaw === null || userIdentityRaw === '' ? 0 : Number(userIdentityRaw)
  if (![0, 1, 2].includes(userIdentity)) {
    return fail('用户身份参数错误')
  }

  const sortField = (searchParams.get('sort_field') || 'total_profit').trim()
  const sortValue = (searchParams.get('sort_value') || 'asc').trim()
  if (sortField && !SORT_FIELDS.has(sortField)) {
    return fail('排序字段参数错误')
  }
  if (sortValue && !['asc', 'desc'].includes(sortValue)) {
    return fail('排序方式参数错误')
  }

  const buffer = await buildPnlExcel({
    uid: uid === '' ? '' : (uid as number),
    code,
    startDate,
    endDate,
    sortField,
    sortValue,
    userIdentity,
    phone,
  })

  const filename = pnlExcelFilename(startDate, endDate)
  // 浏览器下载名；前端 exportFile 也可能另存为「实时盈亏导出.xlsx」
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  })
}
