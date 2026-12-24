import 'server-only'
import { and, eq, ne } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhNicknameRecord,
  mhPointsLog,
  mhTaskRewardReceiveLog,
  mhUser,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

export class UserEditError extends Error {
  constructor(message: string, public code = 1) {
    super(message)
    this.name = 'UserEditError'
  }
}

const NICKNAME_MAX = 8
const SOURCE_ID_BASE = 2 // TaskRewardReceiveLogModel::SOURCE_ID_BASE 用户基础设置
const REWARD_TYPE_POINTS = 0
const POINTS_TYPE_ADD = 1
const UPDATE_USER_INFO_REWARD = 14 // PointsLogModel::UPDATE_USER_INFO_REWARD

// 对齐 PHP removeDomainFromUrl
export function removeDomainFromUrl(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const u = new URL(trimmed)
      return u.pathname.replace(/^\/+/, '')
    }
  }
  catch {
    // fallthrough
  }
  return trimmed.replace(/^\/+/, '')
}

async function withUserLock<T>(uid: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (!locked) throw new UserEditError('操作過於頻繁,請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
}

// POST /user/userEdit — 对齐 UserController::userEdit
export async function editUserProfile(uid: number, nicknameRaw: string, avatarRaw: string) {
  const nickname = nicknameRaw.trim()
  const avatar = removeDomainFromUrl(avatarRaw)
  if (!nickname) throw new UserEditError('昵稱參數錯誤')
  if (!avatar) throw new UserEditError('頭像參數錯誤')

  const vipSwitch = Number(await getConfigValue('vip_user_setting_switch', '0'))

  return withUserLock(uid, async () => {
    const now = getHongKongNow()
    await db.transaction(async (tx) => {
      const [user] = await tx
        .select({
          uid: mhUser.uid,
          nickname: mhUser.nickname,
          avatar: mhUser.avatar,
          points: mhUser.points,
          userIdentity: mhUser.userIdentity,
        })
        .from(mhUser)
        .where(eq(mhUser.uid, uid))
        .limit(1)
        .for('update')
      if (!user) throw new UserEditError('用戶不存在')

      const updateData: { nickname?: string, avatar?: string } = {}

      if (nickname && nickname !== user.nickname) {
        if ([...nickname].length > NICKNAME_MAX) {
          throw new UserEditError(`昵稱最多${NICKNAME_MAX}個字`)
        }
        const [dup] = await tx
          .select({ uid: mhUser.uid })
          .from(mhUser)
          .where(and(eq(mhUser.nickname, nickname), ne(mhUser.uid, uid)))
          .limit(1)
        if (dup) throw new UserEditError('昵稱已被使用')
        updateData.nickname = nickname
      }

      if (avatar && avatar !== removeDomainFromUrl(user.avatar || '')) {
        updateData.avatar = avatar
      }

      if (!updateData.nickname && !updateData.avatar) {
        throw new UserEditError('資料未變更')
      }

      const updated = await tx
        .update(mhUser)
        .set(updateData)
        .where(eq(mhUser.uid, uid))
        .returning({ uid: mhUser.uid })
      if (!updated.length) throw new UserEditError('用戶資料更新失敗')

      if (updateData.nickname) {
        await tx.insert(mhNicknameRecord).values({
          uid,
          oldNickname: user.nickname || '',
          newNickname: nickname,
          createTime: now,
        })
      }

      // 对齐 vip_user_setting_switch：首次完善资料发积分
      if (vipSwitch > 0) {
        const [done] = await tx
          .select({ id: mhTaskRewardReceiveLog.taskReceiveLogId })
          .from(mhTaskRewardReceiveLog)
          .where(and(
            eq(mhTaskRewardReceiveLog.uid, uid),
            eq(mhTaskRewardReceiveLog.sourceId, SOURCE_ID_BASE),
          ))
          .limit(1)
        if (!done) {
          const pointsYuan = Number(await getConfigValue('vip_user_setting_points', '0'))
          if (pointsYuan > 0) {
            const pointsFen = yuanToFen(pointsYuan)
            const before = Number(user.points ?? 0)
            const [ptsUp] = await tx
              .update(mhUser)
              .set({ points: before + pointsFen })
              .where(and(eq(mhUser.uid, uid), eq(mhUser.points, before)))
              .returning({ uid: mhUser.uid })
            if (!ptsUp) throw new UserEditError('積分發放失敗')

            await tx.insert(mhPointsLog).values({
              uid,
              type: POINTS_TYPE_ADD,
              before,
              num: pointsFen,
              after: before + pointsFen,
              introduce: '',
              sourceId: UPDATE_USER_INFO_REWARD,
              createTime: now,
            })
            await tx.insert(mhTaskRewardReceiveLog).values({
              uid,
              taskId: 0,
              sourceId: SOURCE_ID_BASE,
              value: 0,
              rewardType: REWARD_TYPE_POINTS,
              rewardValue: pointsYuan,
              num: 1,
              createTime: now,
            })
          }
        }
      }
    })
    return null
  })
}
