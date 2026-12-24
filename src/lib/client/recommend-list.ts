import 'server-only'

import { eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { bcMulDiv10, fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'

export type RecommendItem = {
  id: number
  box_type: number
  name: string
  cover_pic: string
  price: number
  new_user: number
  weigh: number
  discounts_rate: number
  real_price: number
}

// 对齐 GlobalService::getRecommendList：四玩法 UNION + weigh/create_time 排序
export async function getRecommendList(params: {
  channel: number
  vipLevel: number
  page: number
  pageSize: number
}): Promise<{ page: number, page_size: number, list: RecommendItem[] }> {
  const { channel, vipLevel, page, pageSize } = params
  const notNewVisible = Number(await getConfigValue('not_new_visible_box', '1'))
  // 与旧库一致：非新人可见配置关且已登录时，额外要求 vip_level > 0
  const vipFilter = !notNewVisible && vipLevel > 0
    ? sql`AND vip_level > 0 AND vip_level <= ${vipLevel}`
    : sql`AND vip_level <= ${vipLevel}`
  const offset = pageSize * (page - 1)

  const rows = await db.execute(sql`
    SELECT * FROM (
      SELECT boundless_id AS id, 1 AS box_type, name, cover_pic, price, new_user, weigh, create_time, discounts_rate
      FROM mh_boundless
      WHERE recommend = 1 AND is_release = 1 AND status = 0 AND (channel & ${channel}) > 0
      ${vipFilter}
      UNION ALL
      SELECT limited_id AS id, 2 AS box_type, name, cover_pic, price, new_user, weigh, create_time, discounts_rate
      FROM mh_limited
      WHERE recommend = 1 AND is_release = 1 AND status = 0 AND (channel & ${channel}) > 0
      ${vipFilter}
      UNION ALL
      SELECT stages_id AS id, 3 AS box_type, name, cover_pic, price, new_user, weigh, create_time, 0 AS discounts_rate
      FROM mh_stages
      WHERE recommend = 1 AND is_release = 1 AND status = 0 AND (channel & ${channel}) > 0
      ${vipFilter}
      UNION ALL
      SELECT casing_id AS id, 4 AS box_type, name, cover_pic, price, new_user, weigh, create_time, discounts_rate
      FROM mh_casing
      WHERE recommend = 1 AND is_release = 1 AND status = 0 AND (channel & ${channel}) > 0
      ${vipFilter}
    ) AS C
    ORDER BY weigh DESC, create_time DESC
    LIMIT ${pageSize} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const list: RecommendItem[] = (rows.rows as Array<Record<string, unknown>>).map((item) => {
    const priceFen = Number(item.price ?? 0)
    const discountsRate = Number(item.discounts_rate ?? 0)
    const priceYuan = fenToYuan(priceFen)
    // 对齐旧：有折扣且展示价>1 时 real_price = fenToYuan(price*rate/10)
    const realPrice = discountsRate > 0 && priceYuan > 1
      ? fenToYuan(bcMulDiv10(priceFen, discountsRate))
      : priceYuan
    return {
      id: Number(item.id),
      box_type: Number(item.box_type),
      name: String(item.name ?? ''),
      cover_pic: getFullPath(String(item.cover_pic ?? ''), domain),
      price: priceYuan,
      new_user: Number(item.new_user ?? 0),
      weigh: Number(item.weigh ?? 0),
      discounts_rate: discountsRate,
      real_price: realPrice,
    }
  })

  return { page, page_size: pageSize, list }
}

// 可选登录态取 vip_level；未登录为 0
export async function getOptionalVipLevel(uid: number): Promise<number> {
  if (!uid) return 0
  const [user] = await db
    .select({ vipLevel: mhUser.vipLevel })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)
  return user?.vipLevel ?? 0
}
