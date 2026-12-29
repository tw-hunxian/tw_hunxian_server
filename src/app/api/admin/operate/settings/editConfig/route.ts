import { requireAdminAuth } from '@/lib/admin/auth'
import { ConfigSettingsError, editConfig } from '@/lib/admin/config-settings'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/operate/settings/editConfig — 对齐 ConfigController::edit
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const config = body.config
  if (config == null) return fail('配置不能为空')
  if (typeof config !== 'object' || Array.isArray(config)) return fail('配置格式不正确')

  try {
    await editConfig(config as Record<string, unknown>)
    return ok(null)
  } catch (e) {
    if (e instanceof ConfigSettingsError) return fail(e.message)
    console.error('[editConfig]', e)
    return fail('更新失败')
  }
}
