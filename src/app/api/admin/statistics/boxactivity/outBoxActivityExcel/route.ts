import { fail } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { boxActivityExcelFilename, outBoxActivityExcel } from '@/lib/admin/boxactivity-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const boxTypeRaw = searchParams.get('box_type')
  const boxType = boxTypeRaw === null || boxTypeRaw === '' ? '' : Number(boxTypeRaw)
  if (boxType !== '' && ![1, 5].includes(boxType as number)) return fail('玩法类型参数错误')

  const rewardTypeRaw = searchParams.get('reward_type')
  const rewardType = rewardTypeRaw === null || rewardTypeRaw === '' ? '' : Number(rewardTypeRaw)
  if (rewardType !== '' && ![1, 2, 3, 4, 5].includes(rewardType as number)) {
    return fail('奖品类型参数错误')
  }

  const code = (searchParams.get('code') || '').trim()
  const boxName = searchParams.get('box_name') || ''
  const goodsName = searchParams.get('goods_name') || ''

  const userIdentityRaw = searchParams.get('user_identity')
  const userIdentity = userIdentityRaw === null || userIdentityRaw === '' ? 0 : Number(userIdentityRaw)
  if (![0, 1, 2].includes(userIdentity)) return fail('用户身份不能为空')

  const buffer = await outBoxActivityExcel({
    boxType,
    code,
    boxName,
    userIdentity,
    startDate,
    endDate,
    goodsName,
    rewardType,
  })
  const filename = boxActivityExcelFilename(startDate, endDate)
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  })
}
