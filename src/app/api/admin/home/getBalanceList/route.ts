import { fail, ok } from '@/lib/response'
import { fetchBalanceList, isValidYmd } from '@/lib/admin/home'
import { requireAdminAuth } from '@/lib/admin/auth'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response
  const { searchParams } = new URL(req.url)
  const page = Math.max(1, Number(searchParams.get('page') || 1) || 1)
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') || 20) || 20))
  const date = (searchParams.get('date') || '').trim()
  if (date && !isValidYmd(date)) {
    return fail('date 格式须为 YYYY-MM-DD')
  }
  const data = await fetchBalanceList(page, limit, date || undefined)
  return ok(data)
}
