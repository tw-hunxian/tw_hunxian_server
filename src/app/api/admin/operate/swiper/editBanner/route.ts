import { requireAdminAuth } from '@/lib/admin/auth'
import { BannerAdminError, editBanner, parseChannel } from '@/lib/admin/banner'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/swiper/editBanner — 对齐 BannerController::edit
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const bannerId = Number(body.banner_id)
  if (!Number.isInteger(bannerId) || bannerId < 1) return fail('轮播ID格式不正确')
  const positionId = Number(body.position_id)
  if (!Number.isInteger(positionId) || positionId < 1) return fail('位置格式不正确')
  if (typeof body.title !== 'string' || !body.title) return fail('标题格式不正确')
  if (typeof body.cover_pic !== 'string' || !body.cover_pic) return fail('封面格式不正确')
  const isRelease = Number(body.is_release)
  if (!Number.isInteger(isRelease)) return fail('显示状态格式不正确')
  const weigh = Number(body.weigh)
  if (!Number.isInteger(weigh)) return fail('权重格式不正确')
  let attrType: number | undefined
  if (body.attr_type != null && body.attr_type !== '') {
    attrType = Number(body.attr_type)
    if (!Number.isInteger(attrType)) return fail('属性类型格式不正确')
  }
  if (body.attr_value != null && typeof body.attr_value !== 'string' && typeof body.attr_value !== 'number') {
    return fail('属性值格式不正确')
  }
  const channel = parseChannel(body.channel)
  if (channel == null) return fail('可见平台格式不正确')

  try {
    await editBanner({
      banner_id: bannerId,
      position_id: positionId,
      title: body.title,
      cover_pic: body.cover_pic,
      is_release: isRelease,
      weigh,
      attr_type: attrType,
      attr_value: body.attr_value == null ? undefined : String(body.attr_value),
      channel,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof BannerAdminError) return fail(e.message)
    console.error('[editBanner]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
