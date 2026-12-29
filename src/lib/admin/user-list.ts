import { and, count, desc, eq, inArray, like, notInArray, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser, mhUserBadgeReceive } from '@/db/schema'

const STATUS_NORMAL = 0

export type UserListFilter = {
  page: number
  limit: number
  uid?: number
  code?: string
  nickname?: string
  phone?: string
  badgeId?: number // 对齐 UserModel::getList 头衔筛选
  badgeStatus?: number | string // 旧默认 ''；''==0 时排除已拥有该头衔的用户
}

export type UserListRow = {
  uid: number
  code: string
  nickname: string
  phone: string
  avatar: string
  vip_level: number
  user_identity: number
  receive_badge_id: number
}

// 对齐 BadgeReceiveModel::getUserReceiveBadgeId
async function getUserReceiveBadgeId(uid: number, badgeId: number): Promise<number> {
  const [row] = await db
    .select({ receiveBadgeId: mhUserBadgeReceive.receiveBadgeId })
    .from(mhUserBadgeReceive)
    .where(and(
      eq(mhUserBadgeReceive.uid, uid),
      eq(mhUserBadgeReceive.status, STATUS_NORMAL),
      eq(mhUserBadgeReceive.badgeId, badgeId),
    ))
    .limit(1)
  return row?.receiveBadgeId ?? 0
}

function buildBaseFilters(f: UserListFilter): SQL[] {
  const parts: SQL[] = []
  if (f.uid != null && f.uid > 0) parts.push(eq(mhUser.uid, f.uid))
  if (f.code) parts.push(eq(mhUser.code, f.code))
  if (f.nickname) parts.push(like(mhUser.nickname, `%${f.nickname}%`))
  if (f.phone) parts.push(eq(mhUser.phone, f.phone))
  return parts
}

// 对齐 UserController::getUserList 精简版（赠送弹窗 + 头衔管理）
export async function getUserList(f: UserListFilter): Promise<{
  list: UserListRow[]
  total: number
  page: number
  limit: number
}> {
  const page = f.page > 0 ? f.page : 1
  const limit = f.limit > 0 ? f.limit : 10
  const offset = (page - 1) * limit
  const badgeId = f.badgeId != null && f.badgeId > 0 ? f.badgeId : 0
  // 对齐旧 '' == 0：未传 badge_status 时走「排除已拥有」分支
  const badgeStatusRaw = f.badgeStatus
  const badgeStatusEmpty = badgeStatusRaw == null || badgeStatusRaw === ''
  const badgeStatusNum = badgeStatusEmpty ? 0 : Number(badgeStatusRaw)
  const badgeStatusTruthy = !badgeStatusEmpty && Boolean(badgeStatusNum)

  let holderUids: number[] = []
  if (badgeId > 0) {
    const holders = await db
      .select({ uid: mhUserBadgeReceive.uid })
      .from(mhUserBadgeReceive)
      .where(and(
        eq(mhUserBadgeReceive.status, STATUS_NORMAL),
        eq(mhUserBadgeReceive.badgeId, badgeId),
      ))
    holderUids = holders.map(h => Number(h.uid ?? 0)).filter(u => u > 0)
  }

  const parts: SQL[] = []
  // 赠送弹窗无 badge_id 时只取正常用户；带头衔筛选时对齐旧 state=-1 不过滤 status
  if (!badgeId) parts.push(eq(mhUser.status, STATUS_NORMAL))
  parts.push(...buildBaseFilters(f))

  if (badgeStatusTruthy && badgeId > 0) {
    if (holderUids.length === 0) return { list: [], total: 0, page, limit }
    parts.push(inArray(mhUser.uid, holderUids))
  } else if (badgeStatusNum === 0 && badgeId > 0) {
    if (holderUids.length > 0) parts.push(notInArray(mhUser.uid, holderUids))
  }

  const where = parts.length > 0 ? and(...parts) : undefined

  let total: number
  if (badgeStatusTruthy && badgeId > 0) {
    // 对齐旧：whereIn 持有人后再按 wheres count
    const [totalRow] = await db.select({ total: count() }).from(mhUser).where(where)
    total = Number(totalRow?.total ?? 0)
  } else if (badgeStatusNum === 0 && badgeId > 0) {
    // 对齐旧 quirk：total = 筛选 count（不含 whereNotIn）- 全部持有人数
    const baseWhere = buildBaseFilters(f)
    const whereNoBadge = baseWhere.length > 0 ? and(...baseWhere) : undefined
    const [totalRow] = await db.select({ total: count() }).from(mhUser).where(whereNoBadge)
    total = Math.max(0, Number(totalRow?.total ?? 0) - holderUids.length)
  } else {
    const [totalRow] = await db.select({ total: count() }).from(mhUser).where(where)
    total = Number(totalRow?.total ?? 0)
  }

  const rows = await db
    .select({
      uid: mhUser.uid,
      code: mhUser.code,
      nickname: mhUser.nickname,
      phone: mhUser.phone,
      avatar: mhUser.avatar,
      vipLevel: mhUser.vipLevel,
      userIdentity: mhUser.userIdentity,
    })
    .from(mhUser)
    .where(where)
    .orderBy(badgeId > 0 ? desc(mhUser.uid) : mhUser.uid)
    .limit(limit)
    .offset(offset)

  const list: UserListRow[] = []
  for (const r of rows) {
    let receiveBadgeId = 0
    if (badgeId > 0) receiveBadgeId = await getUserReceiveBadgeId(r.uid, badgeId)
    list.push({
      uid: r.uid,
      code: r.code ?? '',
      nickname: r.nickname ?? '',
      phone: r.phone ?? '',
      avatar: r.avatar ?? '',
      vip_level: r.vipLevel ?? 0,
      user_identity: r.userIdentity ?? 0,
      receive_badge_id: receiveBadgeId,
    })
  }

  return { list, total, page, limit }
}
