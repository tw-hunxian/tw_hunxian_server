import { fail } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import {
  outBoxCoinTradeExcel,
  outCashTradeExcel,
  outGameCoinTradeExcel,
  outTradeExcel,
  tradeExcelFilename,
} from '@/lib/admin/trade-statistics'

const PAY_MODE_INTEGRAL = 1
const PAY_MODE_CASH = 2
const PAY_MODE_BOX_COIN = 3
const PAY_MODE_GAME_COIN = 4

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate) return fail('开始时间不能为空')
  if (!endDate) return fail('结束时间不能为空')

  const code = (searchParams.get('code') || '').trim()
  const typeRaw = searchParams.get('type')
  const type = typeRaw === null || typeRaw === '' ? '' : Number(typeRaw)
  if (type !== '' && ![1, 2].includes(type as number)) return fail('类型参数错误')

  const orderNo = (searchParams.get('order_no') || '').trim()
  const tradeNo = (searchParams.get('trade_no') || '').trim()
  const payMode = Number(searchParams.get('pay_mode') || 1)
  if (![PAY_MODE_INTEGRAL, PAY_MODE_CASH, PAY_MODE_BOX_COIN, PAY_MODE_GAME_COIN].includes(payMode)) {
    return fail('参数错误')
  }

  const userIdentityRaw = searchParams.get('user_identity')
  const userIdentity = userIdentityRaw === null || userIdentityRaw === '' ? '' : Number(userIdentityRaw)
  if (userIdentity !== '' && ![0, 1, 2].includes(userIdentity as number)) {
    return fail('用户身份不能为空')
  }

  const f = {
    code,
    type,
    userIdentity,
    startDate,
    endDate,
    orderNo,
    tradeNo,
  }

  let buffer: Buffer
  if (payMode === PAY_MODE_CASH) {
    buffer = await outCashTradeExcel(f)
  } else if (payMode === PAY_MODE_INTEGRAL) {
    buffer = await outTradeExcel(f)
  } else if (payMode === PAY_MODE_BOX_COIN) {
    buffer = await outBoxCoinTradeExcel(f)
  } else {
    buffer = await outGameCoinTradeExcel(f)
  }

  const filename = tradeExcelFilename(startDate, endDate)
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  })
}
