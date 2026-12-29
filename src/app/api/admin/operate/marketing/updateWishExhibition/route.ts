import { requireAdminAuth } from '@/lib/admin/auth'
import {
  updateWishExhibition,
  WishExhibitionAdminError,
  type WishPlayInput,
  type WishRewardInput,
} from '@/lib/admin/wish-exhibition-admin'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/updateWishExhibition
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const wishExhibitionId = Number(body.wish_exhibition_id)
  if (!Number.isInteger(wishExhibitionId) || wishExhibitionId < 1) return fail('展馆ID格式有误')
  const name = typeof body.name === 'string' ? body.name : ''
  if (!name) return fail('名称格式不正确')
  const weigh = body.weigh == null || body.weigh === '' ? 0 : Number(body.weigh)
  if (body.weigh != null && body.weigh !== '' && !Number.isInteger(weigh)) return fail('权重格式不正确')
  const startDate = typeof body.start_date === 'string' ? body.start_date : ''
  const endDate = typeof body.end_date === 'string' ? body.end_date : ''
  if (!startDate || Number.isNaN(Date.parse(startDate))) return fail('开始日期格式有误')
  if (!endDate || Number.isNaN(Date.parse(endDate))) return fail('结束日期格式有误')
  const goodsNum = Number(body.goods_num)
  if (!Number.isInteger(goodsNum) || goodsNum < 1) return fail('商品數量格式有誤')
  const everyDayCreateNum = Number(body.every_day_create_num)
  if (!Number.isInteger(everyDayCreateNum) || everyDayCreateNum < 1) return fail('每天創建數量格式有誤')

  if (!Array.isArray(body.reward_list) || !body.reward_list.length) return fail('奖励列表格式不正确')
  const rewardList: WishRewardInput[] = []
  for (const raw of body.reward_list) {
    const r = raw as Record<string, unknown>
    const rewardType = Number(r.reward_type)
    if (![1, 2, 3, 4, 5, 6].includes(rewardType)) return fail('奖励列表格式不正确')
    const rewardCoinType = Number(r.reward_coin_type)
    if (![0, 1, 2, 3].includes(rewardCoinType)) return fail('奖励列表格式不正确')
    if (r.reward_value == null || r.reward_value === '') return fail('奖励列表格式不正确')
    const num = Number(r.num)
    if (!Number.isInteger(num)) return fail('奖励列表格式不正确')
    rewardList.push({
      reward_type: rewardType,
      reward_coin_type: rewardCoinType,
      reward_value: r.reward_value as number | string,
      num,
    })
  }

  if (!Array.isArray(body.play_list) || !body.play_list.length) return fail('玩法列表格式有誤')
  const playList: WishPlayInput[] = []
  for (const raw of body.play_list) {
    const p = raw as Record<string, unknown>
    const playType = Number(p.play_type)
    if (![1, 2, 5].includes(playType)) return fail('玩法列表格式有誤')
    const masterId = Number(p.master_id)
    if (!Number.isInteger(masterId) || masterId < 1) return fail('玩法列表格式有誤')
    if (!Array.isArray(p.level_list)) return fail('玩法列表格式有誤')
    playList.push({
      play_type: playType,
      master_id: masterId,
      level_list: (p.level_list as unknown[]).map((l) => Number(l)),
    })
  }

  try {
    await updateWishExhibition({
      wish_exhibition_id: wishExhibitionId,
      name,
      weigh,
      start_date: startDate,
      end_date: endDate,
      goods_num: goodsNum,
      every_day_create_num: everyDayCreateNum,
      reward_list: rewardList,
      play_list: playList,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof WishExhibitionAdminError) return fail(e.message)
    console.error('[updateWishExhibition]', e)
    return fail('失敗')
  }
}
