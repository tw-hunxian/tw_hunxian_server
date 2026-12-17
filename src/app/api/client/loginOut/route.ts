import { readBearerToken, revokeLoginToken } from '@/lib/client/auth'
import { ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/loginOut — 1:1 迁移自 LoginController::loginOut：删除 token 映射，不校验登录态
export async function POST(request: Request) {
  await revokeLoginToken(readBearerToken(request))
  return ok([], '登出成功')
}
