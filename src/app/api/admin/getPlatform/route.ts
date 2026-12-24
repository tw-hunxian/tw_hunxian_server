import { ok, fail } from '@/lib/response'
import { createAdminCaptcha } from '@/lib/admin/captcha'

// 对齐旧 GET /back/v1/getPlatform：返回验证码
export async function GET() {
  try {
    const captcha_img = await createAdminCaptcha()
    return ok({ captcha_img })
  } catch (e) {
    console.error(e)
    return fail('验证码生成失败', 1, 500)
  }
}
