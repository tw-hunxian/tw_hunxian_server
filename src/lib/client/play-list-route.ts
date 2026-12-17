import type { PlayKey } from './boxes'
import { getPlayBoxList } from './boxes'
import { fail, ok } from '@/lib/response'

// 1:1 迁移自 tw_backend 6 个玩法 Controller::lists 参数校验与默认参数
export async function handlePlayListRequest(play: PlayKey, request: Request) {
  const params = new URL(request.url).searchParams
  const page = Number(params.get('page') ?? 1)
  const pageSize = Number(params.get('page_size') ?? 20)
  const channel = Number(params.get('channel') ?? 31)
  const categoryId = Number(params.get('category_id') ?? 0)
  const sortField = params.get('sort_field') ?? ''
  const sortValue = params.get('sort_value') ?? ''

  if (!Number.isInteger(page) || page < 1) return fail('頁碼參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 8 || pageSize > 50) return fail('每頁條數參數錯誤')
  if (!Number.isInteger(channel) || (play === 'casing' ? channel < 1 : channel < 0)) return fail('渠道參數錯誤')
  if (!Number.isInteger(categoryId) || categoryId < 0) return fail('分類參數錯誤')
  if (sortField && sortField !== 'price') return fail('排序欄位錯誤')
  if (sortValue && sortValue !== 'asc' && sortValue !== 'desc') return fail('排序方向錯誤')

  const data = await getPlayBoxList(play, {
    page,
    pageSize,
    vipLevel: 0, // 游客默认 0，待登录态迁移后接入当前用户 vip_level
    channel,
    categoryId,
    sortField,
    sortValue,
  })
  return ok(data)
}
