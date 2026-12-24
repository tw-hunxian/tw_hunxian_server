import { ok } from '@/lib/response'
import { fetchTopData } from '@/lib/admin/home'
import { requireAdminAuth } from '@/lib/admin/auth'

// 后台首页顶部指标卡；对齐旧 /back/v1/home/getTopData
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response
  const data = await fetchTopData()
  return ok(data)
}
