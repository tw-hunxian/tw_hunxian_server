import { and, count, eq, like, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'

const STATUS_NORMAL = 0

export type UserListFilter = {
  page: number
  limit: number
  uid?: number
  code?: string
  nickname?: string
  phone?: string
}

export type UserListRow = {
  uid: number
  code: string
  nickname: string
  phone: string
  vip_level: number
  user_identity: number
}

// 对齐 UserController::getUserList 精简版（赠送弹窗筛选）
export async function getUserList(f: UserListFilter): Promise<{
  list: UserListRow[]
  total: number
  page: number
  limit: number
}> {
  const page = f.page > 0 ? f.page : 1
  const limit = f.limit > 0 ? f.limit : 10
  const offset = (page - 1) * limit

  const parts: SQL[] = [eq(mhUser.status, STATUS_NORMAL)] // 赠送列表只取正常用户
  if (f.uid != null && f.uid > 0) parts.push(eq(mhUser.uid, f.uid))
  if (f.code) parts.push(eq(mhUser.code, f.code)) // 编号精确匹配
  if (f.nickname) parts.push(like(mhUser.nickname, `%${f.nickname}%`))
  if (f.phone) parts.push(eq(mhUser.phone, f.phone)) // 手机号精确匹配

  const where = and(...parts)

  const [totalRow] = await db.select({ total: count() }).from(mhUser).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      uid: mhUser.uid,
      code: mhUser.code,
      nickname: mhUser.nickname,
      phone: mhUser.phone,
      vipLevel: mhUser.vipLevel,
      userIdentity: mhUser.userIdentity,
    })
    .from(mhUser)
    .where(where)
    .orderBy(mhUser.uid)
    .limit(limit)
    .offset(offset)

  const list: UserListRow[] = rows.map((r) => ({
    uid: r.uid,
    code: r.code ?? '',
    nickname: r.nickname ?? '',
    phone: r.phone ?? '',
    vip_level: r.vipLevel ?? 0,
    user_identity: r.userIdentity ?? 0,
  }))

  return { list, total, page, limit }
}
