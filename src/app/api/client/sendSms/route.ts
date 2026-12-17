import { AREA_TAIWAN, isValidAreaCode } from '@/lib/client/area-code'
import { generateSmsCode, getSendLimitCount, markSendPlatformError, recordSendSuccess, sendSmsByArea } from '@/lib/client/sms'
import { isMissingParam, readJsonBody } from '@/lib/client/request-body'
import { findUserByPhone, isPhoneAllowed } from '@/lib/client/user'
import { logApiError } from '@/lib/common/api-error-log'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/sendSms — 1:1 迁移自 LoginController::sendSms（choice=1 用户登录验证码）
export async function POST(request: Request) {
  const body = await readJsonBody(request)

  // 对应 Validator：phone 必填，choice 必填且为整数；先校验 phone 再校验 choice
  if (isMissingParam(body.phone)) return fail('手機號格式有誤')
  if (isMissingParam(body.choice) || !Number.isInteger(Number(body.choice))) return fail('choice 錯誤！')

  const phone = String(body.phone)
  const choice = Number(body.choice)
  // 默认台湾：仅当请求未携带 area_code 时使用默认值，与 PHP input('area_code', '886') 一致
  const areaCode = body.area_code !== undefined ? String(body.area_code) : AREA_TAIWAN

  try {
    if (!isValidAreaCode(areaCode)) {
      // 旧库此处 trans('message.invalid_area_code') 在语言包中未定义，原样返回键名
      return fail('message.invalid_area_code')
    }
    // 黑名单手机号统一返回「发送失败」，不暴露黑名单信息
    if (!(await isPhoneAllowed(phone))) return fail('驗證碼發送失敗，請稍後重試')

    // 台湾号码若不带前导 0，需先确认是已存在用户，发送时再补 0（旧库行为，保持不变）
    let sendPhone = phone
    if (areaCode === AREA_TAIWAN && /^[1-9]\d*$/.test(phone)) {
      if (!(await findUserByPhone(phone))) return fail('手機號長度有誤')
      sendPhone = `0${phone}`
    }

    if (choice !== 1) return fail('choice 錯誤！')

    // 30 分钟内同一手机号最多 3 次（超过即拒绝）
    const previousCount = await getSendLimitCount(phone)
    if (previousCount && previousCount >= 3) return fail('驗證碼發送頻繁，請稍後重試')

    const code = generateSmsCode()
    const sent = await sendSmsByArea(areaCode, sendPhone, code)
    if (!sent) {
      // 短信平台异常时打标记，2 小时内标记存在；旧库此处还会触发告警，告警链路未迁移
      await markSendPlatformError()
      return fail('系統繁忙,請稍後重試')
    }

    await recordSendSuccess(phone, previousCount, code)
    return ok([], '發送成功')
  }
  catch (error) {
    await logApiError({ route: '/api/client/sendSms', error })
    return fail('系統繁忙,請稍後重試')
  }
}
