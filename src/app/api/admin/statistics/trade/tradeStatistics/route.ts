import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import {
  boxCoinTradeStatistics,
  cashTradeStatistics,
  gameCoinTradeStatistics,
  tradeStatistics,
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

  let data
  if (payMode === PAY_MODE_CASH) {
    data = await cashTradeStatistics(f)
  } else if (payMode === PAY_MODE_INTEGRAL) {
    data = await tradeStatistics(f)
  } else if (payMode === PAY_MODE_BOX_COIN) {
    data = await boxCoinTradeStatistics(f)
  } else {
    data = await gameCoinTradeStatistics(f)
  }
  return ok(data)
}
