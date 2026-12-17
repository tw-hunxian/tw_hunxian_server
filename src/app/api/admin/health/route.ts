import { ok } from '@/lib/response'

// 后台健康检查。tw_hunxian_admin 通过 rewrites 把 /api/admin/* 转发到这里，
// 用于联调代理是否通畅。这里不做鉴权，后续接入后台登录时需在此补充校验。
export async function GET() {
  return ok({ scope: 'admin', status: 'up', time: new Date().toISOString() })
}
