import { requireAdminAuth } from '@/lib/admin/auth'
import { BoutiqueAdminError, editBoutique } from '@/lib/admin/boutique-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/editBoutique
export async function POST(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return fail('参数有误')
  }

  const boutiqueId = Number(body.boutique_id)
  if (!Number.isInteger(boutiqueId) || boutiqueId < 1) return fail('赏品等级ID不能为空')
  if (body.level_name != null && typeof body.level_name !== 'string') return fail('等级名称格式不正确')
  if (body.animation != null && !Array.isArray(body.animation)) return fail('动画格式不正确')

  const animation = Array.isArray(body.animation)
    ? body.animation.map((item) => {
        const row = (item ?? {}) as Record<string, unknown>
        return {
          animation_id: row.animation_id == null || row.animation_id === '' ? 0 : Number(row.animation_id),
          animation_url: typeof row.animation_url === 'string' ? row.animation_url : '',
        }
      })
    : []

  try {
    await editBoutique({
      boutique_id: boutiqueId,
      level_name: typeof body.level_name === 'string' ? body.level_name : '',
      animation,
    })
    return ok(null)
  } catch (e) {
    if (e instanceof BoutiqueAdminError) return fail(e.message)
    console.error('[editBoutique]', e)
    return fail('系统繁忙，请稍后重试')
  }
}
