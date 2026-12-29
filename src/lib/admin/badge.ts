import { and, count, desc, eq, like, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhUserBadge, mhUserBadgeReceive } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

const STATUS_NORMAL = 0
const STATUS_DELETE = 1

export class BadgeAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BadgeAdminError'
  }
}

export type BadgeListParams = {
  page: number
  limit: number
  title?: string
  attrType?: number | ''
  // attrSonType：旧 is_null 才筛；Controller 默认 0，常态不筛，故不入参
}

export type BadgeWriteInput = {
  title: string
  cover_pic: string
  weigh: number
  start_time: string
  end_time: string
  attr_type: number
  attr_son_type: number
  attr_value: number // 前端传元；入库 *100 成分
  badge_id?: number
}

function formatDateOnly(v: unknown): string {
  if (v == null || v === '') return ''
  if (typeof v === 'string') return v.slice(0, 10)
  if (v instanceof Date) return formatTs(v).slice(0, 10)
  return String(v).slice(0, 10)
}

// 对齐 BadgeModel::getList
export async function getBadgeList(params: BadgeListParams) {
  const page = params.page > 0 ? params.page : 1
  const limit = params.limit > 0 ? params.limit : 20
  const title = (params.title ?? '').trim()

  const whereParts: SQL[] = [eq(mhUserBadge.status, STATUS_NORMAL)]
  if (title) whereParts.push(like(mhUserBadge.title, `%${title}%`))
  if (params.attrType !== '' && params.attrType != null && Number(params.attrType) > 0) {
    whereParts.push(eq(mhUserBadge.attrType, Number(params.attrType)))
  }
  // 对齐旧 getList：仅 is_null($attr_son_type) 才筛；Controller 默认传 0，故常态不筛

  const where = and(...whereParts)
  const [totalRow] = await db.select({ total: count() }).from(mhUserBadge).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select()
    .from(mhUserBadge)
    .where(where)
    .orderBy(desc(mhUserBadge.weigh), desc(mhUserBadge.badgeId))
    .offset((page - 1) * limit)
    .limit(limit)

  const list = rows.map((r) => ({
    badge_id: r.badgeId,
    title: r.title,
    attr_type: r.attrType,
    attr_son_type: r.attrSonType,
    attr_value: r.attrValue,
    cover_pic: r.coverPic,
    status: r.status,
    weigh: r.weigh,
    start_time: formatDateOnly(r.startTime),
    end_time: formatDateOnly(r.endTime),
    create_time: r.createTime ? formatTs(r.createTime) : '',
    update_time: r.updateTime ? formatTs(r.updateTime) : null,
  }))

  return { total, page, limit, list }
}

function assertAttrSonType(attrType: number, attrSonType: number) {
  // 对齐 BadgeService：现金消费/平台流水不允许子类型 > 0
  if ([1, 2].includes(attrType) && attrSonType > 0) {
    throw new BadgeAdminError('属性子类型错误')
  }
}

// 对齐 BadgeService::add（attr_value * 100，不走 yuanToFen）
export async function addBadge(input: BadgeWriteInput): Promise<void> {
  assertAttrSonType(input.attr_type, input.attr_son_type)
  const now = getHongKongNow()
  try {
    await db.insert(mhUserBadge).values({
      title: input.title,
      attrType: input.attr_type,
      attrValue: Number(input.attr_value) * 100,
      attrSonType: input.attr_son_type,
      startTime: input.start_time,
      endTime: input.end_time,
      weigh: input.weigh,
      coverPic: input.cover_pic,
      status: STATUS_NORMAL,
      createTime: now,
      updateTime: now,
    })
  } catch (e) {
    throw new BadgeAdminError(e instanceof Error ? e.message : '失败')
  }
}

// 对齐 BadgeService::edit
export async function editBadge(input: BadgeWriteInput): Promise<void> {
  const badgeId = Number(input.badge_id)
  const [model] = await db
    .select({ badgeId: mhUserBadge.badgeId })
    .from(mhUserBadge)
    .where(eq(mhUserBadge.badgeId, badgeId))
    .limit(1)
  if (!model) throw new BadgeAdminError('頭銜未找到') // 对齐 backMessage.badge_not_found 原文

  assertAttrSonType(input.attr_type, input.attr_son_type)
  const now = getHongKongNow()
  try {
    await db
      .update(mhUserBadge)
      .set({
        title: input.title,
        attrType: input.attr_type,
        attrSonType: input.attr_son_type,
        attrValue: Number(input.attr_value) * 100,
        startTime: input.start_time,
        endTime: input.end_time,
        weigh: input.weigh,
        coverPic: input.cover_pic,
        status: STATUS_NORMAL,
        updateTime: now,
      })
      .where(eq(mhUserBadge.badgeId, badgeId))
  } catch (e) {
    throw new BadgeAdminError(e instanceof Error ? e.message : '失败')
  }
}

// 对齐 BadgeService::del（有领取记录不可删）
export async function delBadge(badgeId: number): Promise<void> {
  const [model] = await db
    .select({ badgeId: mhUserBadge.badgeId })
    .from(mhUserBadge)
    .where(eq(mhUserBadge.badgeId, badgeId))
    .limit(1)
  if (!model) throw new BadgeAdminError('頭銜未找到')

  const [owned] = await db
    .select({ receiveBadgeId: mhUserBadgeReceive.receiveBadgeId })
    .from(mhUserBadgeReceive)
    .where(and(
      eq(mhUserBadgeReceive.status, STATUS_NORMAL),
      eq(mhUserBadgeReceive.badgeId, badgeId),
    ))
    .limit(1)
  if (owned) throw new BadgeAdminError('頭銜已有玩家領取，不可刪除')

  const now = getHongKongNow()
  try {
    await db
      .update(mhUserBadge)
      .set({ status: STATUS_DELETE, updateTime: now })
      .where(eq(mhUserBadge.badgeId, badgeId))
  } catch (e) {
    throw new BadgeAdminError(e instanceof Error ? e.message : '失败')
  }
}

// 对齐 BadgeService::giveBadge
export async function giveBadge(badgeId: number, uid: number, adminId: number): Promise<void> {
  const [badge] = await db
    .select({ badgeId: mhUserBadge.badgeId })
    .from(mhUserBadge)
    .where(eq(mhUserBadge.badgeId, badgeId))
    .limit(1)
  if (!badge) throw new BadgeAdminError('頭銜未找到')

  const [exists] = await db
    .select({ receiveBadgeId: mhUserBadgeReceive.receiveBadgeId })
    .from(mhUserBadgeReceive)
    .where(and(
      eq(mhUserBadgeReceive.uid, uid),
      eq(mhUserBadgeReceive.badgeId, badgeId),
      eq(mhUserBadgeReceive.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (exists) throw new BadgeAdminError('此頭銜玩家已擁有')

  const now = getHongKongNow()
  try {
    await db.insert(mhUserBadgeReceive).values({
      uid,
      badgeId,
      status: STATUS_NORMAL,
      adminId,
      createTime: now,
      updateTime: now,
    })
  } catch (e) {
    throw new BadgeAdminError(e instanceof Error ? e.message : '失败')
  }
}

// 对齐 BadgeService::delUserBadge（软删领取记录）
export async function delUserBadge(receiveBadgeId: number): Promise<void> {
  const [model] = await db
    .select({ receiveBadgeId: mhUserBadgeReceive.receiveBadgeId })
    .from(mhUserBadgeReceive)
    .where(eq(mhUserBadgeReceive.receiveBadgeId, receiveBadgeId))
    .limit(1)
  if (!model) throw new BadgeAdminError('頭銜未找到')

  const now = getHongKongNow()
  try {
    await db
      .update(mhUserBadgeReceive)
      .set({ status: STATUS_DELETE, updateTime: now })
      .where(eq(mhUserBadgeReceive.receiveBadgeId, receiveBadgeId))
  } catch (e) {
    throw new BadgeAdminError(e instanceof Error ? e.message : '失败')
  }
}
