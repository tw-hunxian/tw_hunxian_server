import { requireAdminAuth } from '@/lib/admin/auth'
import { baseEditLimited, LimitedAdminError } from '@/lib/admin/limited-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/box/limited/baseEdit — 对齐 LimitedController::baseEdit
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const limitedId = Number(body.limited_id)
  const channel = Number(body.channel)
  const categoryId = Number(body.category_id)
  const name = body.name != null ? String(body.name) : ''
  const coverPic = body.cover_pic != null ? String(body.cover_pic) : ''
  const bigPic = body.big_pic != null ? String(body.big_pic) : ''
  const vipLevel = Number(body.vip_level)
  const weigh = Number(body.weigh)
  const newUser = Number(body.new_user)
  const recommend = Number(body.recommend)

  if (!Number.isInteger(limitedId) || limitedId < 1) return fail('一番赏 ID格式不正确')
  if (!Number.isInteger(channel)) return fail('可见平台格式不正确')
  if (!Number.isInteger(categoryId) || categoryId < 1) return fail('分类格式不正确')
  if (!name) return fail('名称格式不正确')
  if (!coverPic) return fail('封面格式不正确')
  if (!bigPic) return fail('内部大图格式不正确')
  if (!Number.isInteger(vipLevel)) return fail('VIP等级格式不正确')
  if (!Number.isInteger(weigh)) return fail('权重格式不正确')
  if (body.limit_num != null && body.limit_num !== '' && !Number.isInteger(Number(body.limit_num))) {
    return fail('限购数不正确')
  }
  if (body.hot_value != null && body.hot_value !== '' && !Number.isInteger(Number(body.hot_value))) {
    return fail('热度值格式不正确')
  }
  if (body.tag_text != null && String(body.tag_text).length > 10) return fail('标签文案格式不正确')
  if (body.tag_color != null && String(body.tag_color).length > 16) return fail('标签文字颜色格式不正确')
  if (body.tag_bg_color != null && String(body.tag_bg_color).length > 16) return fail('标签背景色格式不正确')
  if (body.new_user != null && body.new_user !== '' && !Number.isInteger(newUser)) return fail('新人格式不正确')
  if (body.recommend != null && body.recommend !== '' && !Number.isInteger(recommend)) return fail('推荐值格式不正确')

  try {
    await baseEditLimited({
      limited_id: limitedId,
      channel,
      category_id: categoryId,
      name,
      cover_pic: coverPic,
      big_pic: bigPic,
      vip_level: vipLevel,
      limit_num: body.limit_num != null && body.limit_num !== '' ? Number(body.limit_num) : 0,
      hot_value: body.hot_value != null && body.hot_value !== '' ? Number(body.hot_value) : 0,
      tag_text: body.tag_text != null ? String(body.tag_text) : '',
      tag_color: body.tag_color != null ? String(body.tag_color) : '',
      tag_bg_color: body.tag_bg_color != null ? String(body.tag_bg_color) : '',
      new_user: Number.isInteger(newUser) ? newUser : 0,
      recommend: Number.isInteger(recommend) ? recommend : 0,
      weigh,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof LimitedAdminError) return fail(e.message)
    console.error('[limited/baseEdit]', e)
    return fail('操作失败')
  }
}
