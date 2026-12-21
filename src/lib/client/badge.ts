import 'server-only'
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhUserBadge, mhUserBadgePrice, mhUserBadgeReceive } from '@/db/schema'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { getHongKongNow, toHongKongTimestamp } from '@/lib/common/hong-kong-time'

const STATUS_NORMAL = 0
const IS_TOP_WEARING = 1 // 对齐 BaseModel::IS_RELEASE_SHOW，佩戴中
const IS_TOP_OFF = 0 // 对齐 BaseModel::IS_RELEASE_HIDE
const ATTR_TYPE_OTHER = 5 // BadgeModel::ATTR_TYPE_OTHER

export type UserBadgeListItem = {
  badge_id: number
  cover_pic: string
  spend_price: string
  target_price: string
  is_top: number
  is_lightup: number
  type: number
  play_type: number
  start_time: string
  end_time: string
}

// 对齐 BadgeReceiveModel::getUserReceiveBadgePic
export async function getUserReceiveBadgePic(uid: number, domain?: string): Promise<string> {
  if (uid < 1) return ''
  const map = await getUserReceiveBadgePicMap([uid], domain)
  return map.get(uid) || ''
}

// 对齐 BadgeReceiveModel::getUserReceiveBadgeTopId
export async function getUserReceiveBadgeTopId(uid: number): Promise<number> {
  if (uid < 1) return 0
  const [row] = await db
    .select({ badgeId: mhUserBadgeReceive.badgeId })
    .from(mhUserBadgeReceive)
    .where(and(
      eq(mhUserBadgeReceive.uid, uid),
      eq(mhUserBadgeReceive.status, STATUS_NORMAL),
      eq(mhUserBadgeReceive.isTop, IS_TOP_WEARING),
    ))
    .limit(1)
  return Number(row?.badgeId ?? 0)
}

// 批量查佩戴头衔图；同请求内按 uid 去重，避免抽赏纪录 N+1
export async function getUserReceiveBadgePicMap(
  uids: number[],
  domain?: string,
): Promise<Map<number, string>> {
  const out = new Map<number, string>()
  const unique = [...new Set(uids.map(u => Number(u || 0)).filter(u => u > 0))]
  if (unique.length === 0) return out

  const rows = await db
    .select({
      uid: mhUserBadgeReceive.uid,
      coverPic: mhUserBadge.coverPic,
    })
    .from(mhUserBadgeReceive)
    .leftJoin(mhUserBadge, eq(mhUserBadge.badgeId, mhUserBadgeReceive.badgeId))
    .where(and(
      inArray(mhUserBadgeReceive.uid, unique),
      eq(mhUserBadgeReceive.status, STATUS_NORMAL),
      eq(mhUserBadgeReceive.isTop, IS_TOP_WEARING),
      eq(mhUserBadge.status, STATUS_NORMAL),
    ))

  const resolvedDomain = domain ?? await getSourceDomainName()
  for (const row of rows) {
    const uid = Number(row.uid ?? 0)
    if (uid < 1 || out.has(uid)) continue
    const pic = getFullPath(row.coverPic || '', resolvedDomain)
    if (pic) out.set(uid, pic)
  }
  return out
}

function formatDateField(value: string | Date | null | undefined): string {
  if (!value) return ''
  if (typeof value === 'string') return value.slice(0, 10)
  return value.toISOString().slice(0, 10)
}

function nowHongKongDatetime(): string {
  return toHongKongTimestamp(new Date()).replace('T', ' ').replace(/\+08:00$/, '')
}

// 对齐 BadgeService::getBadgeList — 活动期内进度（分）
async function getBadgeSpendFen(args: {
  uid: number
  attrType: number
  attrSonType: number
  startTime: string
  endTime: string
}): Promise<number> {
  if (!args.startTime || !args.endTime) return 0
  const range = and(
    eq(mhUserBadgePrice.uid, args.uid),
    gte(mhUserBadgePrice.date, args.startTime),
    lte(mhUserBadgePrice.date, args.endTime),
  )

  if (args.attrType === 1) {
    // 现金消费
    const [row] = await db.select({ v: sql<string>`coalesce(sum(${mhUserBadgePrice.cashPrice}), 0)` }).from(mhUserBadgePrice).where(range)
    return Number(row?.v ?? 0)
  }
  if (args.attrType === 2) {
    // 全部流水
    const [row] = await db.select({
      v: sql<string>`coalesce(sum(${mhUserBadgePrice.cashPrice} + ${mhUserBadgePrice.integral} + ${mhUserBadgePrice.boxCoin}), 0)`,
    }).from(mhUserBadgePrice).where(range)
    return Number(row?.v ?? 0)
  }
  if (args.attrType === 3) {
    // 模式流水
    if (args.attrSonType === 0) {
      const [row] = await db.select({
        v: sql<string>`coalesce(sum(${mhUserBadgePrice.cashPrice} + ${mhUserBadgePrice.integral} + ${mhUserBadgePrice.boxCoin}), 0)`,
      }).from(mhUserBadgePrice).where(range)
      return Number(row?.v ?? 0)
    }
    const [row] = await db.select({
      v: sql<string>`coalesce(sum(case when ${mhUserBadgePrice.attrType} = ${args.attrSonType} then ${mhUserBadgePrice.cashPrice} + ${mhUserBadgePrice.integral} + ${mhUserBadgePrice.boxCoin} else 0 end), 0)`,
    }).from(mhUserBadgePrice).where(range)
    return Number(row?.v ?? 0)
  }
  if (args.attrType === 4) {
    // 出奖金额
    if (args.attrSonType === 0) {
      const [row] = await db.select({ v: sql<string>`coalesce(sum(${mhUserBadgePrice.drawPrice}), 0)` }).from(mhUserBadgePrice).where(range)
      return Number(row?.v ?? 0)
    }
    const [row] = await db.select({
      v: sql<string>`coalesce(sum(case when ${mhUserBadgePrice.attrType} = ${args.attrSonType} then ${mhUserBadgePrice.drawPrice} else 0 end), 0)`,
    }).from(mhUserBadgePrice).where(range)
    return Number(row?.v ?? 0)
  }
  return 0
}

// 对齐 BadgeModel::getClientBadgeList + BadgeService::badgeHandle
export async function getUserBadgeList(uid: number): Promise<UserBadgeListItem[]> {
  const rows = await db
    .select({
      badgeId: mhUserBadge.badgeId,
      title: mhUserBadge.title,
      coverPic: mhUserBadge.coverPic,
      attrType: mhUserBadge.attrType,
      attrSonType: mhUserBadge.attrSonType,
      attrValue: mhUserBadge.attrValue,
      startTime: mhUserBadge.startTime,
      endTime: mhUserBadge.endTime,
      weigh: mhUserBadge.weigh,
      receiveUid: mhUserBadgeReceive.uid,
      isTop: mhUserBadgeReceive.isTop,
      receiveStatus: mhUserBadgeReceive.status,
    })
    .from(mhUserBadge)
    .leftJoin(
      mhUserBadgeReceive,
      and(
        eq(mhUserBadgeReceive.badgeId, mhUserBadge.badgeId),
        eq(mhUserBadgeReceive.uid, uid),
        eq(mhUserBadgeReceive.status, STATUS_NORMAL),
      ),
    )
    .where(eq(mhUserBadge.status, STATUS_NORMAL))
    .orderBy(desc(mhUserBadgeReceive.isTop), desc(mhUserBadge.weigh), desc(mhUserBadge.badgeId))

  const domain = await getSourceDomainName()
  const nowStr = nowHongKongDatetime()
  const out: UserBadgeListItem[] = []

  for (const row of rows) {
    const receiveUid = Number(row.receiveUid ?? 0)
    const receiveStatus = row.receiveStatus == null ? -1 : Number(row.receiveStatus)
    const isLightup = receiveUid === uid && receiveStatus === STATUS_NORMAL ? 1 : 0
    const endTime = formatDateField(row.endTime)
    const startTime = formatDateField(row.startTime)
    const attrType = Number(row.attrType ?? 0)

    // 未点亮且（已过期 或 类型=其他）不展示，对齐旧 badgeHandle
    if (isLightup !== 1 && (endTime < nowStr || attrType === ATTR_TYPE_OTHER)) continue

    const spendFen = await getBadgeSpendFen({
      uid,
      attrType,
      attrSonType: Number(row.attrSonType ?? 0),
      startTime,
      endTime,
    })

    out.push({
      badge_id: Number(row.badgeId),
      cover_pic: getFullPath(row.coverPic || '', domain),
      spend_price: String(fenToYuan(spendFen)),
      target_price: String(fenToYuan(row.attrValue)),
      is_top: Number(row.isTop ?? 0),
      is_lightup: isLightup,
      type: attrType,
      play_type: Number(row.attrSonType ?? 0),
      start_time: startTime,
      end_time: endTime,
    })
  }

  return out
}

// 对齐 BadgeReceiveModel::setBadgeTop：先全清再佩戴指定头衔
export async function setBadgeTop(uid: number, badgeId: number): Promise<boolean> {
  if (uid < 1 || badgeId < 1) return false

  const [owned] = await db
    .select({ receiveBadgeId: mhUserBadgeReceive.receiveBadgeId })
    .from(mhUserBadgeReceive)
    .where(and(
      eq(mhUserBadgeReceive.uid, uid),
      eq(mhUserBadgeReceive.status, STATUS_NORMAL),
      eq(mhUserBadgeReceive.badgeId, badgeId),
    ))
    .limit(1)

  if (!owned) return false

  const now = getHongKongNow()
  await db.transaction(async (tx) => {
    await tx
      .update(mhUserBadgeReceive)
      .set({ isTop: IS_TOP_OFF, updateTime: now })
      .where(eq(mhUserBadgeReceive.uid, uid))
    await tx
      .update(mhUserBadgeReceive)
      .set({ isTop: IS_TOP_WEARING, updateTime: now })
      .where(eq(mhUserBadgeReceive.receiveBadgeId, owned.receiveBadgeId))
  })
  return true
}
