import { fail, ok } from '@/lib/response'
import { loginByAccount } from '@/lib/admin/auth'
import { getClientRealIp } from '@/lib/admin/client-ip'

// 对齐旧 POST /back/v1/login/account
export async function POST(req: Request) {
  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return fail('请求体无效')
  }

  const username = String(body.username ?? '').trim()
  const password = String(body.password ?? '')
  const platform = String(body.platform ?? '')
  const captcha = String(body.captcha ?? '')
  const key = String(body.key ?? '')

  if (!username) return fail('用户名不能为空')
  if (!password) return fail('密码不能为空')
  if (!platform) return fail('口令不能为空')
  if (!captcha) return fail('验证码不能为空')
  if (!key) return fail('验证码 key 不能为空')

  const result = await loginByAccount({
    username,
    password,
    platform,
    captcha,
    key,
    clientIp: getClientRealIp(req),
  })

  if (!result.ok) {
    return fail(result.msg)
  }
  return ok(result.data)
}
