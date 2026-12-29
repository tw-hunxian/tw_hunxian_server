import 'server-only'
import type { SQL } from 'drizzle-orm'
import { and, asc, count, desc, eq, gt, lte, sql, sum } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhCasing,
  mhConfig,
  mhKing,
  mhLimited,
  mhLimitedAssociation,
  mhLimitedBox,
  mhStages,
  mhTouch,
} from '@/db/schema'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import { calcDiscountPriceYuan, fenToYuan, getFullPath, getSourceDomainName } from './format'
import { getHotValueMap } from './hot-value'

const CONFIG_CACHE_TTL_SEC = 86400 // 对齐旧 ConfigModel::getConfigValByName

export type PlayKey = 'limited' | 'king' | 'boundless' | 'stages' | 'casing' | 'touch'

export interface PlayListParams {
  page: number
  pageSize: number
  vipLevel: number
  channel: number
  categoryId: number
  sortField: string
  sortValue: string
}

const PLAY_TABLE_MAP = {
  limited: { table: mhLimited, idCol: mhLimited.limitedId, idField: 'limited_id', pid: 2, mode: 'LIMITED' },
  king: { table: mhKing, idCol: mhKing.kingId, idField: 'king_id', pid: 6, mode: 'KING' },
  boundless: { table: mhBoundless, idCol: mhBoundless.boundlessId, idField: 'boundless_id', pid: 1, mode: 'BOUNDLESS' },
  stages: { table: mhStages, idCol: mhStages.stagesId, idField: 'stages_id', pid: 3, mode: 'STAGES' },
  casing: { table: mhCasing, idCol: mhCasing.casingId, idField: 'casing_id', pid: 4, mode: 'CASING' },
  touch: { table: mhTouch, idCol: mhTouch.touchId, idField: 'touch_id', pid: 7, mode: 'TOUCH' },
} as const

export async function getConfigValue(name: string, defaultVal: string): Promise<string> {
  const cacheKey = buildRedisKey(`config:${name}`)
  const redis = getRedis()
  try {
    const cached = await redis.get(cacheKey)
    if (cached != null) return cached
  } catch {
    // Redis 不可用时降级查库，避免拖垮读配置
  }

  const [row] = await db.select({ value: mhConfig.value }).from(mhConfig).where(eq(mhConfig.name, name)).limit(1)
  if (!row) return defaultVal

  try {
    await redis.set(cacheKey, row.value, 'EX', CONFIG_CACHE_TTL_SEC)
  } catch {
    // 回写失败不影响返回
  }
  return row.value
}

// 对齐旧 ConfigModel::getConfigValByName('three_party_notarization', 0) > 0；非数字视为关闭
// 关键开关直读库并回写缓存，避免 Redis 残留 "1" 导致关了仍走三方
export async function isThreePartyNotarizationEnabled(): Promise<boolean> {
  const [row] = await db
    .select({ value: mhConfig.value })
    .from(mhConfig)
    .where(eq(mhConfig.name, 'three_party_notarization'))
    .limit(1)
  const raw = String(row?.value ?? '0').trim()
  const cacheKey = buildRedisKey('config:three_party_notarization')
  try {
    const redis = getRedis()
    await redis.set(cacheKey, raw, 'EX', CONFIG_CACHE_TTL_SEC)
  } catch {
    // 缓存失败不影响开关判断
  }
  const n = Number(raw)
  return Number.isFinite(n) && n > 0
}

// 1:1 迁移自 tw_backend 各玩法 Model::getAll + Service::listHandle
export async function getPlayBoxList(play: PlayKey, params: PlayListParams) {
  const meta = PLAY_TABLE_MAP[play]
  const t = meta.table
  const notNewVisible = Number(await getConfigValue('not_new_visible_box', '1'))
  // 图片域名只取一次，列表中每条记录拼接时复用
  const domain = await getSourceDomainName()

  const conditions: SQL[] = [
    eq(t.isRelease, 1),
    eq(t.status, 0),
    // channel 为位掩码，与旧库 Model::getAll 的 channel & ? > 0 一致
    sql`(${t.channel} & ${params.channel}) > 0`,
  ]
  if (!notNewVisible && params.vipLevel > 0) {
    conditions.push(gt(t.vipLevel, 0), lte(t.vipLevel, params.vipLevel))
  }
  else {
    conditions.push(lte(t.vipLevel, params.vipLevel))
  }
  if (params.categoryId > 0) {
    conditions.push(eq(t.categoryId, params.categoryId))
  }

  const orderBy = params.sortField === 'price' && (params.sortValue === 'asc' || params.sortValue === 'desc')
    ? [params.sortValue === 'asc' ? asc(t.price) : desc(t.price), desc(t.createTime)]
    : [desc(t.weigh), desc(t.createTime)]

  const [{ total }] = await db.select({ total: count() }).from(t).where(and(...conditions))
  const rows = await db
    .select({
      id: meta.idCol,
      categoryId: t.categoryId,
      name: t.name,
      coverPic: t.coverPic,
      // mh_stages 无 big_pic / discounts_rate，列表用空串与 0 占位对齐旧推荐接口
      bigPic: play === 'stages' ? sql<string>`''` : (t as Exclude<typeof t, typeof mhStages>).bigPic,
      price: t.price,
      vipLevel: t.vipLevel,
      discountsRate: play === 'stages' ? sql<number>`0` : (t as Exclude<typeof t, typeof mhStages>).discountsRate,
      newUser: t.newUser,
      hotValue: t.hotValue,
      tagText: t.tagText,
      tagColor: t.tagColor,
      tagBgColor: t.tagBgColor,
    })
    .from(t)
    .where(and(...conditions))
    .orderBy(...orderBy)
    .limit(params.pageSize)
    .offset(params.pageSize * (params.page - 1))

  const ids = rows.map(r => r.id)
  const hotValueMap = await getHotValueMap(play, ids)

  const list = await Promise.all(rows.map(async (row) => {
    const priceYuan = fenToYuan(row.price)
    const discountsRate = Number(row.discountsRate ?? 0)
    // 与原 LimitedService::listHandle 一致：discounts_rate > 0 且 price > 1 元时计算折后价
    const realPrice = discountsRate > 0 && priceYuan > 1
      ? calcDiscountPriceYuan(row.price, discountsRate)
      : priceYuan

    let isFinish: 0 | 1 = 0
    let totalNum = 0
    let stock = 0
    if (play === 'limited') {
      const [{ cnt }] = await db
        .select({ cnt: count() })
        .from(mhLimitedBox)
        .where(and(eq(mhLimitedBox.limitedId, row.id), eq(mhLimitedBox.isFinish, 0)))
      isFinish = cnt > 0 ? 0 : 1

      // 与 PHP LimitedBoxModel::getInProgressBoxId 对齐：优先取未完成箱子（按 box_num 升序）；全部完成时回退到第一个箱子
      let [inProgress] = await db
        .select({ boxId: mhLimitedBox.limitedBoxId })
        .from(mhLimitedBox)
        .where(and(eq(mhLimitedBox.limitedId, row.id), eq(mhLimitedBox.isFinish, 0)))
        .orderBy(asc(mhLimitedBox.boxNum))
        .limit(1)
      if (!inProgress) {
        [inProgress] = await db
          .select({ boxId: mhLimitedBox.limitedBoxId })
          .from(mhLimitedBox)
          .where(eq(mhLimitedBox.limitedId, row.id))
          .orderBy(asc(mhLimitedBox.boxNum))
          .limit(1)
      }
      if (inProgress) {
        const [stockRow] = await db
          .select({ num: sum(mhLimitedAssociation.num), stock: sum(mhLimitedAssociation.stock) })
          .from(mhLimitedAssociation)
          .where(and(eq(mhLimitedAssociation.limitedId, row.id), eq(mhLimitedAssociation.limitedBoxId, inProgress.boxId)))
        totalNum = Number(stockRow?.num ?? 0)
        stock = Number(stockRow?.stock ?? 0)
      }
    }

    return {
      id: row.id,
      [meta.idField]: row.id,
      pid: meta.pid,
      mode: meta.mode,
      category_id: row.categoryId,
      name: row.name,
      cover_pic: getFullPath(row.coverPic, domain),
      big_pic: getFullPath(row.bigPic, domain),
      price: priceYuan,
      real_price: realPrice,
      discounts_rate: discountsRate,
      vip_level: row.vipLevel,
      new_user: row.newUser,
      tag_text: row.tagText || undefined,
      tag_color: row.tagColor || undefined,
      tag_bg_color: row.tagBgColor || undefined,
      hot_value: hotValueMap[row.id] ?? row.hotValue,
      is_finish: isFinish,
      total_num: totalNum,
      stock,
      last_interval: 0,
      select_goods_total: 0,
      light_up_num: 0,
      is_wish_exhibition: false,
    }
  }))

  return { total, list }
}
