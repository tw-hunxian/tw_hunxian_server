import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import {
  boxCoinTradeStatisticsList,
  cashTradeStatisticsList,
  gameCoinTradeStatisticsList,
  tradeStatisticsList,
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

  const page = Math.max(1, Number(searchParams.get('page') || 1) || 1)
  const limit = Math.max(1, Number(searchParams.get('limit') || 10) || 10)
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

  let data
  if (payMode === PAY_MODE_CASH) {
    data = await cashTradeStatisticsList(page, limit, f)
  } else if (payMode === PAY_MODE_INTEGRAL) {
    data = await tradeStatisticsList(page, limit, f)
  } else if (payMode === PAY_MODE_BOX_COIN) {
    data = await boxCoinTradeStatisticsList(page, limit, f)
  } else {
    data = await gameCoinTradeStatisticsList(page, limit, f)
  }
  return ok(data)
}
