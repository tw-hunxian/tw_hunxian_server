import { requireAdminAuth } from '@/lib/admin/auth'
import { AdAdminError, editAd } from '@/lib/admin/ad'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/ad/edit
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const adId = Number(body.ad_id)
  if (!Number.isInteger(adId) || adId < 1) return fail('广告ID格式不正确')
  if (body.platform != null && body.platform !== '' && body.platform !== 'all' && body.platform !== 'pwa') {
    return fail('可用平台格式有误')
  }
  if (typeof body.title !== 'string' || !body.title) return fail('标题格式不正确')
  if (body.cover_pic != null && typeof body.cover_pic !== 'string') return fail('封面格式不正确')
  const attrType = Number(body.attr_type)
  if (!Number.isInteger(attrType)) return fail('属性类型格式不正确')
  if (body.attr_value == null) return fail('属性值格式不正确')
  if (body.new_user != null && body.new_user !== '' && ![0, 1].includes(Number(body.new_user))) {
    return fail('新人格式不正确')
  }
  const isRelease = Number(body.is_release)
  if (![0, 1].includes(isRelease)) return fail('显示状态格式不正确')
  const weigh = Number(body.weigh)
  if (!Number.isInteger(weigh)) return fail('权重格式不正确')

  try {
    await editAd({
      ad_id: adId,
      platform: body.platform == null ? 'all' : String(body.platform),
      title: body.title,
      cover_pic: typeof body.cover_pic === 'string' ? body.cover_pic : '',
      attr_type: attrType,
      attr_value: body.attr_value,
      new_user: body.new_user == null || body.new_user === '' ? 0 : Number(body.new_user),
      is_release: isRelease,
      weigh,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof AdAdminError) return fail(e.message)
    console.error('[ad/edit]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
