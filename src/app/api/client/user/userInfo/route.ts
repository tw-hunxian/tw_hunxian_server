import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/user/userInfo — 1:1 迁移自 UserController::userInfo（需登录）
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    // 鉴权失败统一 401，错误码沿用旧库 400001~400006
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  try {
    const [user] = await db.select().from(mhUser).where(eq(mhUser.uid, uid)).limit(1)
    if (!user) return fail('獲取用戶信息失敗，請稍後重試')

    // 上级 CODE：仅当存在邀请人时查询，与旧库 parent_code 逻辑一致
    let parentCode = ''
    if (user.pid > 0) {
      const [parent] = await db.select({ code: mhUser.code }).from(mhUser).where(eq(mhUser.uid, user.pid)).limit(1)
      parentCode = parent?.code ?? ''
    }

    return ok({
      uid: user.uid,
      code: user.code,
      phone: user.phone,
      email: '', // 邮箱登录未迁移，固定为空
      nickname: user.nickname,
      avatar: getFullPath(user.avatar, await getSourceDomainName()),
      integral: fenToYuan(user.integral), // 余额库内单位为分，返回元
      points: Math.floor(fenToYuan(user.points)),
      game_coin: Math.floor(fenToYuan(user.gameCoin)),
      soul_coins: fenToYuan(user.soulCoins),
      vip_level: user.vipLevel,
      user_identity: user.userIdentity,
      create_time: user.createTime,
      pid: user.pid,
      area_code: user.areaCode,
      vip_level_icon: '', // VIP 等级图标依赖 VIP 表，未迁移
      badge_pic: '', // 勋章数据未迁移
      badge_id: 0,
      parent_code: parentCode,
    })
  }
  catch {
    return fail('獲取用戶信息失敗，請稍後重試')
  }
}
