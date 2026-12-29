import { requireAdminAuth } from '@/lib/admin/auth'
import { addBadge, BadgeAdminError } from '@/lib/admin/badge'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/marketing/addBadge — 对齐 BadgeController::add
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const title = typeof body.title === 'string' ? body.title : ''
  const coverPic = typeof body.cover_pic === 'string' ? body.cover_pic : ''
  const startTime = typeof body.start_time === 'string' ? body.start_time : ''
  const endTime = typeof body.end_time === 'string' ? body.end_time : ''
  const weigh = Number(body.weigh)
  const attrType = Number(body.attr_type)
  const attrSonType = Number(body.attr_son_type)
  const attrValue = Number(body.attr_value)

  if (!title) return fail('标题不能为空')
  if (typeof body.title !== 'string') return fail('标题格式不正确')
  if (!coverPic) return fail('封面不能为空')
  if (typeof body.cover_pic !== 'string') return fail('封面格式不正确')
  if (!startTime) return fail('start_time 格式错误')
  if (!endTime) return fail('end_time 格式错误')
  if (body.weigh == null || body.weigh === '') return fail('权重不能为空')
  if (!Number.isInteger(weigh)) return fail('权重格式不正确')
  if (body.attr_type == null || body.attr_type === '') return fail('属性类型不能为空')
  if (!Number.isInteger(attrType)) return fail('属性类型格式不正确')
  if (body.attr_son_type == null || body.attr_son_type === '') return fail('属性类型格式不正确')
  if (!Number.isInteger(attrSonType)) return fail('属性类型格式不正确')
  if (body.attr_value == null || body.attr_value === '') return fail('属性值格式不正确')
  if (!Number.isInteger(attrValue)) return fail('属性值格式不正确')

  try {
    await addBadge({
      title,
      cover_pic: coverPic,
      weigh,
      start_time: startTime,
      end_time: endTime,
      attr_type: attrType,
      attr_son_type: attrSonType,
      attr_value: attrValue,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof BadgeAdminError) return fail(e.message)
    console.error('[addBadge]', e)
    return fail('失败')
  }
}
