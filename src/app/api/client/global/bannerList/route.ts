import { and, count, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhBanner } from '@/db/schema'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

const ALLOWED_CHANNELS = [1, 2, 4, 8, 16, 32, 63]
const ATTR_VALUE_POSTER = 1 // 活动海报

// GET /api/client/global/bannerList — 1:1 迁移自 GlobalController::bannerList
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const page = Number(params.get('page') ?? 1)
  const pageSize = Number(params.get('page_size') ?? 20)
  const positionId = Number(params.get('position_id'))
  const channel = Number(params.get('channel') ?? 63)

  if (!Number.isInteger(page) || page < 1) return fail('頁碼參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 5 || pageSize > 50) return fail('每頁條數參數錯誤')
  if (!Number.isInteger(positionId) || positionId < 1) return fail('位置參數錯誤')
  if (!ALLOWED_CHANNELS.includes(channel)) return fail('渠道參數錯誤')

  const whereClause = and(
    eq(mhBanner.positionId, positionId),
    eq(mhBanner.isRelease, 1),
    sql`(${mhBanner.channel} & ${channel}) > 0`,
  )

  const [{ total }] = await db.select({ total: count() }).from(mhBanner).where(whereClause)
  const rows = await db
    .select({
      banner_id: mhBanner.bannerId,
      title: mhBanner.title,
      cover_pic: mhBanner.coverPic,
      attr_type: mhBanner.attrType,
      attr_value: mhBanner.attrValue,
    })
    .from(mhBanner)
    .where(whereClause)
    .orderBy(desc(mhBanner.weigh), desc(mhBanner.bannerId))
    .limit(pageSize)
    .offset(pageSize * (page - 1))

  const domain = await getSourceDomainName()
  const list = rows.map(item => ({
    ...item,
    cover_pic: getFullPath(item.cover_pic, domain),
    // 仅活动海报（attr_type=1）的 attr_value 是图片路径，其他类型是普通值，不能拼域名
    attr_value: item.attr_type === ATTR_VALUE_POSTER ? getFullPath(item.attr_value, domain) : item.attr_value,
  }))

  return ok({ total, list })
}
