import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { DiyError, getDiyClientLists } from '@/lib/client/diy'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/diy/lists — 对齐 DiyController::lists（可未登录）
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 20)
  const sortVal = (sp.get('sort_val') === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc'
  const name = sp.get('name') ?? ''

  if (!Number.isInteger(page) || page < 1) return fail('分頁參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 8 || pageSize > 50) return fail('分頁參數錯誤')

  let uid = 0
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (!(error instanceof ClientAuthError)) return fail('系統繁忙,請稍後重試')
  }

  try {
    const data = await getDiyClientLists({
      page,
      pageSize,
      sortVal,
      name: name || undefined,
      uid: uid || undefined,
    })
    return ok(data)
  }
  catch (error) {
    if (error instanceof DiyError) return fail(error.message)
    console.error('[diy/lists]', error)
    return fail('系統繁忙,請稍後重試')
  }
}
