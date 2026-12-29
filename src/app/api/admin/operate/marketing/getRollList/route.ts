import { requireAdminAuth } from '@/lib/admin/auth'
import { getRollList } from '@/lib/admin/roll-list'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/operate/marketing/getRollList — 对齐 RollController::getRollList
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const title = searchParams.get('title') ?? ''

  const isOpenRaw = searchParams.get('is_open')
  let isOpen: number | '' = ''
  if (isOpenRaw !== null && isOpenRaw !== '') {
    const n = Number(isOpenRaw)
    if (!Number.isInteger(n) || ![0, 1].includes(n)) return fail('参数有误')
    isOpen = n
  }

  const isReleaseRaw = searchParams.get('is_release')
  let isRelease: number | '' = ''
  if (isReleaseRaw !== null && isReleaseRaw !== '') {
    const n = Number(isReleaseRaw)
    if (!Number.isInteger(n) || ![0, 1].includes(n)) return fail('显示状态格式不正确')
    isRelease = n
  }

  const statusRaw = searchParams.get('status')
  let status: number | '' = ''
  if (statusRaw !== null && statusRaw !== '') {
    const n = Number(statusRaw)
    if (!Number.isInteger(n) || ![0, 1].includes(n)) return fail('status 格式不正确')
    status = n
  }

  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 10 : Number(limitRaw)
  if (!Number.isInteger(page) || page < 1) return fail('分页格式有误')
  if (!Number.isInteger(limit) || limit < 10) return fail('分页长度格式有误')

  const typeRaw = searchParams.get('type')
  const type = typeRaw == null || typeRaw === '' ? 0 : Number(typeRaw)
  if (typeRaw != null && typeRaw !== '' && (!Number.isInteger(type) || ![1, 2].includes(type))) {
    return fail('参数有误')
  }

  const data = await getRollList({ page, limit, title, isOpen, isRelease, status, type })
  return ok(data)
}
