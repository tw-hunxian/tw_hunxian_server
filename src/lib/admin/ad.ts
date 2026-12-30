import { and, count, desc, eq, like, ne, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhAd,
  mhBoundless,
  mhCasing,
  mhCoupon,
  mhKing,
  mhLimited,
  mhStages,
  mhTouch,
} from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

export class AdAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdAdminError'
  }
}

const STATUS_NORMAL = 0
const STATUS_DELETE = 1

export const ATTR_TYPE_AD = 1
export const ATTR_TYPE_COUPON = 2
export const ATTR_TYPE_BOUNDLESS = 3
export const ATTR_TYPE_LIMITED = 4
export const ATTR_TYPE_STAGES = 5
export const ATTR_TYPE_CASING = 6
export const ATTR_TYPE_ALL_PLAY = 100

type AdRow = typeof mhAd.$inferSelect

function num(v: unknown): number {
  return Number(v ?? 0)
}

function rowToListItem(r: AdRow) {
  return {
    ad_id: r.adId,
    platform: r.platform,
    title: r.title,
    cover_pic: r.coverPic,
    attr_type: r.attrType,
    attr_value: r.attrValue,
    new_user: r.newUser,
    weigh: r.weigh,
    is_release: r.isRelease,
    status: r.status,
    create_time: r.createTime ? formatTs(r.createTime) : null,
  }
}

export async function getAdList(input: { page: number, limit: number, title: string }) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit
  const title = input.title.trim()

  const where = title
    ? and(eq(mhAd.status, STATUS_NORMAL), like(mhAd.title, `%${title}%`))
    : eq(mhAd.status, STATUS_NORMAL)

  const [totalRow] = await db.select({ total: count() }).from(mhAd).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select()
    .from(mhAd)
    .where(where)
    .orderBy(desc(mhAd.weigh), desc(mhAd.adId))
    .limit(limit)
    .offset(offset)

  return { total, page, limit, list: rows.map(rowToListItem) }
}

async function getBoundlessName(id: number) {
  const [r] = await db.select({ name: mhBoundless.name }).from(mhBoundless).where(eq(mhBoundless.boundlessId, id)).limit(1)
  return r?.name ?? ''
}
async function getLimitedName(id: number) {
  const [r] = await db.select({ name: mhLimited.name }).from(mhLimited).where(eq(mhLimited.limitedId, id)).limit(1)
  return r?.name ?? ''
}
async function getStagesName(id: number) {
  const [r] = await db.select({ name: mhStages.name }).from(mhStages).where(eq(mhStages.stagesId, id)).limit(1)
  return r?.name ?? ''
}
async function getCasingName(id: number) {
  const [r] = await db.select({ name: mhCasing.name }).from(mhCasing).where(eq(mhCasing.casingId, id)).limit(1)
  return r?.name ?? ''
}
async function getKingName(id: number) {
  const [r] = await db.select({ name: mhKing.name }).from(mhKing).where(eq(mhKing.kingId, id)).limit(1)
  return r?.name ?? ''
}
async function getTouchName(id: number) {
  const [r] = await db.select({ name: mhTouch.name }).from(mhTouch).where(eq(mhTouch.touchId, id)).limit(1)
  return r?.name ?? ''
}

async function getPlayDetail(play: { id: number, box_type: number }) {
  let name = ''
  switch (play.box_type) {
    case 1: name = await getBoundlessName(play.id); break
    case 2: name = await getLimitedName(play.id); break
    case 5: name = await getStagesName(play.id); break
    case 6: name = await getCasingName(play.id); break
    case 8: name = await getKingName(play.id); break
    case 9: name = await getTouchName(play.id); break
    default: return null
  }
  if (!name) return null
  return { id: play.id, box_type: play.box_type, name }
}

async function getAllPlayAttrValueData(attrValue: string) {
  if (!attrValue) return []
  let playList: unknown
  try {
    playList = JSON.parse(attrValue)
  } catch {
    return []
  }
  if (!Array.isArray(playList)) return []
  const data: Array<{ id: number, box_type: number, name: string }> = []
  for (const play of playList) {
    if (!play || typeof play !== 'object') continue
    const p = play as { id?: unknown, box_type?: unknown }
    if (p.id == null || p.box_type == null) continue
    const detail = await getPlayDetail({ id: num(p.id), box_type: num(p.box_type) })
    if (detail) data.push(detail)
  }
  return data
}

async function detailAttrValueData(row: AdRow): Promise<unknown> {
  switch (row.attrType) {
    case ATTR_TYPE_AD:
      return row.attrValue
    case ATTR_TYPE_COUPON: {
      let couponArr: Array<{ coupon_id: number, num?: number, name?: string }> = []
      try {
        couponArr = row.attrValue ? JSON.parse(row.attrValue) as typeof couponArr : []
      } catch {
        couponArr = []
      }
      if (!Array.isArray(couponArr)) couponArr = []
      const couponIds = couponArr.map(v => num(v.coupon_id)).filter(Boolean)
      const list = couponIds.length
        ? await db.select({ coupon_id: mhCoupon.couponId, name: mhCoupon.name }).from(mhCoupon).where(
            sql`${mhCoupon.couponId} IN (${sql.join(couponIds.map(id => sql`${id}`), sql`, `)})`,
          )
        : []
      const byId = new Map(list.map(v => [v.coupon_id, v.name]))
      return couponArr.map(v => ({
        coupon_id: num(v.coupon_id),
        num: num(v.num ?? 1),
        name: byId.get(num(v.coupon_id)) ?? '未知',
      }))
    }
    case ATTR_TYPE_BOUNDLESS: {
      const id = num(row.attrValue)
      const [r] = await db
        .select({ boundless_id: mhBoundless.boundlessId, name: mhBoundless.name, cover_pic: mhBoundless.coverPic, price: mhBoundless.price })
        .from(mhBoundless)
        .where(eq(mhBoundless.boundlessId, id))
        .limit(1)
      return r ?? null
    }
    case ATTR_TYPE_LIMITED: {
      const id = num(row.attrValue)
      const [r] = await db
        .select({ limited_id: mhLimited.limitedId, name: mhLimited.name, cover_pic: mhLimited.coverPic, price: mhLimited.price })
        .from(mhLimited)
        .where(eq(mhLimited.limitedId, id))
        .limit(1)
      return r ?? null
    }
    case ATTR_TYPE_STAGES: {
      const id = num(row.attrValue)
      const [r] = await db
        .select({ stages_id: mhStages.stagesId, name: mhStages.name, cover_pic: mhStages.coverPic, price: mhStages.price })
        .from(mhStages)
        .where(eq(mhStages.stagesId, id))
        .limit(1)
      return r ?? null
    }
    case ATTR_TYPE_CASING: {
      const id = num(row.attrValue)
      const [r] = await db
        .select({ casing_id: mhCasing.casingId, name: mhCasing.name, cover_pic: mhCasing.coverPic, price: mhCasing.price })
        .from(mhCasing)
        .where(eq(mhCasing.casingId, id))
        .limit(1)
      return r ?? null
    }
    case ATTR_TYPE_ALL_PLAY:
      return getAllPlayAttrValueData(row.attrValue)
    default:
      return {}
  }
}

export async function getAdDetail(adId: number) {
  const [row] = await db.select().from(mhAd).where(eq(mhAd.adId, adId)).limit(1)
  if (!row) throw new AdAdminError('廣告未找到')
  const attr_value_data = await detailAttrValueData(row)
  return {
    ...rowToListItem(row),
    attr_value_data,
  }
}

async function checkPwaExist(excludeAdId = 0) {
  const where = excludeAdId
    ? and(eq(mhAd.platform, 'pwa'), eq(mhAd.status, STATUS_NORMAL), ne(mhAd.adId, excludeAdId))
    : and(eq(mhAd.platform, 'pwa'), eq(mhAd.status, STATUS_NORMAL))
  const [row] = await db.select({ id: mhAd.adId }).from(mhAd).where(where).limit(1)
  return Boolean(row)
}

function encodeAttrValue(attrType: number, attrValue: unknown): string {
  if (attrType === ATTR_TYPE_COUPON || attrType === ATTR_TYPE_ALL_PLAY) {
    return JSON.stringify(attrValue ?? [])
  }
  return attrValue == null ? '' : String(attrValue)
}

export async function addAd(input: {
  platform?: string
  title: string
  cover_pic?: string
  attr_type: number
  attr_value: unknown
  new_user?: number
  is_release: number
  weigh: number
}) {
  const platform = String(input.platform ?? 'all').trim() || 'all'
  if (platform === 'pwa' && await checkPwaExist()) {
    throw new AdAdminError('廣告PWA已存在, 请先删除')
  }

  const now = getHongKongNow()
  await db.insert(mhAd).values({
    platform,
    title: input.title,
    coverPic: input.cover_pic ?? '',
    attrType: input.attr_type,
    attrValue: encodeAttrValue(input.attr_type, input.attr_value),
    newUser: input.new_user ?? 0,
    isRelease: input.is_release,
    weigh: input.weigh,
    status: STATUS_NORMAL,
    createTime: now,
  })
}

export async function editAd(input: {
  ad_id: number
  platform?: string
  title: string
  cover_pic?: string
  attr_type: number
  attr_value: unknown
  new_user?: number
  is_release: number
  weigh: number
}) {
  const [row] = await db.select().from(mhAd).where(eq(mhAd.adId, input.ad_id)).limit(1)
  if (!row) throw new AdAdminError('廣告未找到')

  const platform = String(input.platform ?? 'all')
  if (platform === 'pwa' && await checkPwaExist(input.ad_id)) {
    throw new AdAdminError('廣告PWA已存在, 请先删除')
  }

  await db
    .update(mhAd)
    .set({
      platform,
      title: input.title,
      coverPic: input.cover_pic ?? '',
      attrType: input.attr_type,
      attrValue: encodeAttrValue(input.attr_type, input.attr_value),
      newUser: input.new_user ?? 0,
      isRelease: input.is_release,
      weigh: input.weigh,
      updateTime: getHongKongNow(),
    })
    .where(eq(mhAd.adId, input.ad_id))
}

export async function delAd(adId: number) {
  const [row] = await db.select({ id: mhAd.adId }).from(mhAd).where(eq(mhAd.adId, adId)).limit(1)
  if (!row) throw new AdAdminError('廣告未找到')
  await db
    .update(mhAd)
    .set({ status: STATUS_DELETE, updateTime: getHongKongNow() })
    .where(eq(mhAd.adId, adId))
}

export async function releaseAd(adId: number) {
  const [row] = await db.select().from(mhAd).where(eq(mhAd.adId, adId)).limit(1)
  if (!row) throw new AdAdminError('廣告未找到')
  const next = Math.abs(num(row.isRelease) - 1)
  await db
    .update(mhAd)
    .set({ isRelease: next, updateTime: getHongKongNow() })
    .where(eq(mhAd.adId, adId))
}

// 对齐 GlobalService::getBoxList
export async function getBoxList(input: { page: number, limit: number, name: string }) {
  const page = input.page > 0 ? input.page : 1
  const limit = Math.min(100, input.limit > 0 ? input.limit : 20)
  const offset = (page - 1) * limit
  const name = input.name.trim()
  const nameClause = name ? sql` AND name LIKE ${`%${name}%`}` : sql``

  const unionSql = sql`
    SELECT boundless_id AS id, 1 AS box_type, name FROM mh_boundless WHERE status = ${STATUS_NORMAL}${nameClause}
    UNION ALL
    SELECT limited_id AS id, 2 AS box_type, name FROM mh_limited WHERE status = ${STATUS_NORMAL}${nameClause}
    UNION ALL
    SELECT stages_id AS id, 5 AS box_type, name FROM mh_stages WHERE status = ${STATUS_NORMAL}${nameClause}
    UNION ALL
    SELECT casing_id AS id, 6 AS box_type, name FROM mh_casing WHERE status = ${STATUS_NORMAL}${nameClause}
    UNION ALL
    SELECT king_id AS id, 8 AS box_type, name FROM mh_king WHERE status = ${STATUS_NORMAL}${nameClause}
    UNION ALL
    SELECT touch_id AS id, 9 AS box_type, name FROM mh_touch WHERE status = ${STATUS_NORMAL}${nameClause}
  `

  const countRes = await db.execute(sql`SELECT COUNT(*)::int AS total FROM (${unionSql}) AS t`)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT id, box_type, name FROM (${unionSql}) AS t
    ORDER BY box_type ASC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const list = (listRes.rows as Array<{ id: number, box_type: number, name: string }>).map(r => ({
    id: num(r.id),
    box_type: num(r.box_type),
    name: r.name,
  }))

  return { total, page, limit, list }
}
