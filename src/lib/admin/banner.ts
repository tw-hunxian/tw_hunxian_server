import { and, count, desc, eq, like, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhBanner, mhBannerPosition } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

export class BannerAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BannerAdminError'
  }
}

const CHANNEL_OK = new Set([1, 2, 4, 8, 16, 32, 63])

function num(v: unknown): number {
  return Number(v ?? 0)
}

export async function getBannerList(input: {
  page: number
  limit: number
  title: string
  is_release: number // -1 全部
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit
  const title = input.title.trim()

  const wheres: SQL[] = []
  if (input.is_release >= 0) wheres.push(eq(mhBanner.isRelease, input.is_release))
  if (title) wheres.push(like(mhBanner.title, `%${title}%`))
  const where = wheres.length ? and(...wheres) : undefined

  const [totalRow] = await db.select({ total: count() }).from(mhBanner).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      banner_id: mhBanner.bannerId,
      position_id: mhBanner.positionId,
      title: mhBanner.title,
      cover_pic: mhBanner.coverPic,
      attr_type: mhBanner.attrType,
      attr_value: mhBanner.attrValue,
      channel: mhBanner.channel,
      weigh: mhBanner.weigh,
      is_release: mhBanner.isRelease,
      create_time: mhBanner.createTime,
      position_title: mhBannerPosition.positionTitle,
    })
    .from(mhBanner)
    .leftJoin(mhBannerPosition, eq(mhBanner.positionId, mhBannerPosition.bannerPositionId))
    .where(where)
    .orderBy(desc(mhBanner.weigh), desc(mhBanner.bannerId))
    .limit(limit)
    .offset(offset)

  const list = rows.map(r => ({
    banner_id: r.banner_id,
    position_id: r.position_id,
    title: r.title,
    cover_pic: r.cover_pic,
    attr_type: r.attr_type,
    attr_value: r.attr_value,
    channel: r.channel,
    weigh: r.weigh,
    is_release: r.is_release,
    create_time: r.create_time ? formatTs(r.create_time) : null,
    position_title: r.position_title ?? null,
  }))

  return { total, page, limit, list }
}

export async function addBanner(input: {
  position_id: number
  title: string
  cover_pic: string
  is_release: number
  weigh: number
  attr_type: number
  attr_value?: string
  channel: number
}) {
  if (!CHANNEL_OK.has(input.channel)) throw new BannerAdminError('可见平台格式不正确')

  const [pos] = await db
    .select({ id: mhBannerPosition.bannerPositionId })
    .from(mhBannerPosition)
    .where(eq(mhBannerPosition.bannerPositionId, input.position_id))
    .limit(1)
  if (!pos) throw new BannerAdminError('位置信息不存在')

  const now = getHongKongNow()
  await db.insert(mhBanner).values({
    positionId: input.position_id,
    title: input.title,
    coverPic: input.cover_pic,
    attrType: input.attr_type,
    attrValue: input.attr_value ?? '',
    channel: input.channel,
    isRelease: input.is_release,
    weigh: input.weigh,
    createTime: now,
  })
}

export async function editBanner(input: {
  banner_id: number
  position_id: number
  title: string
  cover_pic: string
  is_release: number
  weigh: number
  attr_type?: number
  attr_value?: string
  channel: number
}) {
  if (!CHANNEL_OK.has(input.channel)) throw new BannerAdminError('可见平台格式不正确')

  const [row] = await db.select().from(mhBanner).where(eq(mhBanner.bannerId, input.banner_id)).limit(1)
  if (!row) throw new BannerAdminError('輪播未找到')

  const [pos] = await db
    .select({ id: mhBannerPosition.bannerPositionId })
    .from(mhBannerPosition)
    .where(eq(mhBannerPosition.bannerPositionId, input.position_id))
    .limit(1)
  if (!pos) throw new BannerAdminError('位置信息不存在')

  const now = getHongKongNow()
  await db
    .update(mhBanner)
    .set({
      positionId: input.position_id,
      title: input.title,
      coverPic: input.cover_pic,
      attrType: input.attr_type != null ? input.attr_type : row.attrType,
      attrValue: input.attr_value != null ? input.attr_value : row.attrValue,
      channel: input.channel,
      isRelease: input.is_release,
      weigh: input.weigh,
      updateTime: now,
    })
    .where(eq(mhBanner.bannerId, input.banner_id))
}

export async function delBanner(bannerId: number) {
  const [row] = await db.select({ id: mhBanner.bannerId }).from(mhBanner).where(eq(mhBanner.bannerId, bannerId)).limit(1)
  if (!row) throw new BannerAdminError('輪播未找到')
  // 对齐旧：物理删除
  await db.delete(mhBanner).where(eq(mhBanner.bannerId, bannerId))
}

export function parseChannel(raw: unknown): number | null {
  const n = num(raw)
  if (!Number.isInteger(n) || !CHANNEL_OK.has(n)) return null
  return n
}
