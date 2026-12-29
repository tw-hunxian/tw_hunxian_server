import { requireAdminAuth } from '@/lib/admin/auth'
import { ExhibitionAdminError, updateExhibition, type ExhibitionRewardInput } from '@/lib/admin/exhibition'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/updateExhibition
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const exhibitionId = Number(body.exhibition_id)
  if (!Number.isInteger(exhibitionId) || exhibitionId < 1) return fail('展馆ID格式有误')
  const name = typeof body.name === 'string' ? body.name : ''
  if (!name) return fail('名称格式不正确')
  const weigh = body.weigh == null || body.weigh === '' ? 0 : Number(body.weigh)
  if (body.weigh != null && body.weigh !== '' && !Number.isInteger(weigh)) return fail('权重格式不正确')
  const startDate = typeof body.start_date === 'string' ? body.start_date : ''
  const endDate = typeof body.end_date === 'string' ? body.end_date : ''
  if (!startDate || Number.isNaN(Date.parse(startDate))) return fail('开始日期格式有误')
  if (!endDate || Number.isNaN(Date.parse(endDate))) return fail('结束日期格式有误')
  const img = typeof body.img === 'string' ? body.img : ''
  if (!img) return fail('图片格式有误')

  if (!Array.isArray(body.goods_ids) || !body.goods_ids.length) return fail('商品ID格式不正确')
  const goodsIds: number[] = []
  for (const id of body.goods_ids) {
    const n = Number(id)
    if (!Number.isInteger(n)) return fail('商品ID格式不正确')
    goodsIds.push(n)
  }

  if (!Array.isArray(body.reward_list) || !body.reward_list.length) return fail('奖励列表格式不正确')
  const rewardList: ExhibitionRewardInput[] = []
  for (const raw of body.reward_list) {
    const r = raw as Record<string, unknown>
    const rewardType = Number(r.reward_type)
    if (![1, 2, 3, 4, 5].includes(rewardType)) return fail('奖励列表格式不正确')
    if (r.reward_value == null || r.reward_value === '') return fail('奖励列表格式不正确')
    const num = Number(r.num)
    if (!Number.isInteger(num)) return fail('奖励列表格式不正确')
    rewardList.push({ reward_type: rewardType, reward_value: r.reward_value as number | string, num })
  }

  try {
    await updateExhibition({
      exhibition_id: exhibitionId,
      name,
      weigh,
      start_date: startDate,
      end_date: endDate,
      img,
      goods_ids: goodsIds,
      reward_list: rewardList,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof ExhibitionAdminError) return fail(e.message)
    console.error('[updateExhibition]', e)
    return fail('失敗')
  }
}
