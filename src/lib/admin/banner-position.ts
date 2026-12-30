import { and, count, desc, eq, ne } from 'drizzle-orm'
import { db } from '@/db'
import { mhBanner, mhBannerPosition } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

export class BannerPositionAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BannerPositionAdminError'
  }
}

export async function getBannerPositionList(input: { page: number, limit: number }) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const [totalRow] = await db.select({ total: count() }).from(mhBannerPosition)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      banner_position_id: mhBannerPosition.bannerPositionId,
      position_title: mhBannerPosition.positionTitle,
      weigh: mhBannerPosition.weigh,
      create_time: mhBannerPosition.createTime,
    })
    .from(mhBannerPosition)
    .orderBy(desc(mhBannerPosition.weigh))
    .limit(limit)
    .offset(offset)

  return {
    total,
    page,
    limit,
    list: rows.map(r => ({
      banner_position_id: r.banner_position_id,
      position_title: r.position_title,
      weigh: r.weigh,
      create_time: r.create_time ? formatTs(r.create_time) : null,
    })),
  }
}

export async function addBannerPosition(input: { position_title: string, weigh?: number }) {
  const positionTitle = input.position_title.trim()
  const [exists] = await db
    .select({ id: mhBannerPosition.bannerPositionId })
    .from(mhBannerPosition)
    .where(eq(mhBannerPosition.positionTitle, positionTitle))
    .limit(1)
  if (exists) throw new BannerPositionAdminError('位置已存在')

  const now = getHongKongNow()
  await db.insert(mhBannerPosition).values({
    positionTitle,
    weigh: input.weigh ?? 0,
    createTime: now,
    updateTime: now,
  })
}

export async function editBannerPosition(input: {
  banner_position_id: number
  position_title: string
  weigh?: number
}) {
  const positionTitle = input.position_title.trim()
  const [row] = await db
    .select()
    .from(mhBannerPosition)
    .where(eq(mhBannerPosition.bannerPositionId, input.banner_position_id))
    .limit(1)
  if (!row) throw new BannerPositionAdminError('位置信息不存在')

  const [dup] = await db
    .select({ id: mhBannerPosition.bannerPositionId })
    .from(mhBannerPosition)
    .where(and(
      eq(mhBannerPosition.positionTitle, positionTitle),
      ne(mhBannerPosition.bannerPositionId, input.banner_position_id),
    ))
    .limit(1)
  if (dup) throw new BannerPositionAdminError('位置已存在')

  await db
    .update(mhBannerPosition)
    .set({
      positionTitle,
      weigh: input.weigh ?? row.weigh,
      updateTime: getHongKongNow(),
    })
    .where(eq(mhBannerPosition.bannerPositionId, input.banner_position_id))
}

export async function delBannerPosition(bannerPositionId: number) {
  const [row] = await db
    .select({ id: mhBannerPosition.bannerPositionId })
    .from(mhBannerPosition)
    .where(eq(mhBannerPosition.bannerPositionId, bannerPositionId))
    .limit(1)
  if (!row) throw new BannerPositionAdminError('位置信息不存在')

  const [used] = await db
    .select({ id: mhBanner.bannerId })
    .from(mhBanner)
    .where(eq(mhBanner.positionId, bannerPositionId))
    .limit(1)
  if (used) throw new BannerPositionAdminError('該位置下已添加輪播圖')

  // 对齐旧：物理删除
  await db.delete(mhBannerPosition).where(eq(mhBannerPosition.bannerPositionId, bannerPositionId))
}

// 对齐旧 getBannerPosition：{ position_title: banner_position_id }
export async function getBannerPositionMap(): Promise<Record<string, number>> {
  const rows = await db
    .select({
      id: mhBannerPosition.bannerPositionId,
      title: mhBannerPosition.positionTitle,
    })
    .from(mhBannerPosition)
    .orderBy(desc(mhBannerPosition.weigh))

  const map: Record<string, number> = {}
  for (const r of rows) {
    map[r.title] = r.id
  }
  return map
}
