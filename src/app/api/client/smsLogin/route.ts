import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { createLoginToken, USER_STATUS_NORMAL } from '@/lib/client/auth'
import { AREA_HONG_KONG, AREA_TAIWAN, isValidAreaCode } from '@/lib/client/area-code'
import { getConfigValue } from '@/lib/client/boxes'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'
import { isMissingParam, readClientIp, readJsonBody } from '@/lib/client/request-body'
import { verifySmsCode } from '@/lib/client/sms'
import { findUserByPhone, generateRandomCode, inspectUniqueUserCode, isPhoneAllowed } from '@/lib/client/user'
import { logApiError } from '@/lib/common/api-error-log'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// 邀请码长度，与旧库 USER_INVITE_CODE_LENGTH 一致
const USER_INVITE_CODE_LENGTH = 6

// POST /api/client/smsLogin — 1:1 迁移自 LoginController::smsLogin（短信登录 / 注册）
export async function POST(request: Request) {
  const body = await readJsonBody(request)

  // 对应 Validator：phone、code 必填，先报 phone 再报 code
  if (isMissingParam(body.phone)) return fail('登錄參數格式有誤[400019]')
  if (isMissingParam(body.code)) return fail('登錄參數格式有誤[400020]')

  const phone = String(body.phone)
  const code = String(body.code)
  // 默认台湾：仅当请求未携带 area_code 时使用默认值
  const areaCode = body.area_code !== undefined ? String(body.area_code) : AREA_TAIWAN
  // 谷歌广告 gclid，仅新用户注册时写入
  const gclid = typeof body.gclid === 'string' ? body.gclid : ''

  try {
    if (!isValidAreaCode(areaCode)) {
      // 旧库此处 trans('message.invalid_area_code') 在语言包中未定义，原样返回键名
      return fail('message.invalid_area_code')
    }
    // 黑名单命中时旧库返回 system_fail(400016)
    if (!(await isPhoneAllowed(phone))) return fail('系統異常，請稍後重試[400016]')

    if (!(await verifySmsCode(phone, code))) return fail('驗證碼錯誤，請稍後重試')

    const loginIp = readClientIp(request)
    const user = await findUserByPhone(phone)

    if (user) {
      // 老用户：状态非正常时返回 system_fail(400017)
      if (user.status !== USER_STATUS_NORMAL) return fail('系統異常，請稍後重試[400017]')

      // 旧库 pid 绑定老用户（GlobalService::bindOldUserByInviteCode）未迁移；IP 归属地查询未迁移，保留原值
      const patch: { lastLoginIp: string, areaCode?: string } = { lastLoginIp: loginIp }
      // 区号为空时补全，已有区号保持不变
      if (!user.areaCode) patch.areaCode = areaCode
      await db.update(mhUser).set(patch).where(eq(mhUser.uid, user.uid))

      const token = await createLoginToken(user.uid)
      return ok({
        uid: user.uid,
        nickname: user.nickname,
        avatar: getFullPath(user.avatar, await getSourceDomainName()),
        token,
      }, '登入成功')
    }

    // 新用户：按区号校验手机号格式；台湾 0 开头共 10 位，香港 8 位数字
    if (areaCode === AREA_HONG_KONG) {
      if (!/^\d{8}$/.test(phone)) return fail('手機號長度有誤')
    }
    else if (!/^0\d{9}$/.test(phone)) {
      return fail('手機號長度有誤')
    }

    // pid 邀请关系（UserInviteCodeModel / 优惠券 / 邀请埋点）未迁移，新用户 pid 固定为 0
    const now = new Date()
    const [created] = await db
      .insert(mhUser)
      .values({
        pid: 0,
        code: await inspectUniqueUserCode('code'),
        inviteCode: await inspectUniqueUserCode('inviteCode', USER_INVITE_CODE_LENGTH),
        phone,
        areaCode,
        nickname: `用戶${generateRandomCode(4)}`,
        avatar: await getConfigValue('default_avatar', ''),
        lastLoginIp: loginIp,
        ipAttribution: '',
        ...(gclid ? { gclid, gclidCreateTime: now } : {}),
        createTime: now,
      })
      .returning({ uid: mhUser.uid, nickname: mhUser.nickname, avatar: mhUser.avatar })

    // 谷歌广告转化上传日志（GoogleConversionLogModel）未迁移
    const token = await createLoginToken(created.uid)
    return ok({
      uid: created.uid,
      nickname: created.nickname,
      avatar: getFullPath(created.avatar, await getSourceDomainName()),
      token,
    }, '登入成功')
  }
  catch (error) {
    await logApiError({ route: '/api/client/smsLogin', error })
    return fail('系統繁忙,請稍後重試')
  }
}
