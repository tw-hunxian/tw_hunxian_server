import { eq, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhBoutique, mhBoundless } from '@/db/schema'
import {
  BoundlessAdminError,
  formatTs,
  num,
  STATUS_NORMAL,
} from '@/lib/admin/boundless-shared'
import { getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'

export { BoundlessAdminError }

function fullPic(path: unknown, domain: string): string {
  const raw = path != null ? String(path) : ''
  return raw ? getFullPath(raw, domain) : ''
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

async function getBoundlessIdsByGoodsName(goodsName: string): Promise<number[]> {
  const like = `%${goodsName}%`
  const rows = await db.execute(sql`
    SELECT bp.boundless_id
    FROM mh_boundless_prize AS bp
    LEFT JOIN mh_goods AS g ON bp.goods_id = g.goods_id
    WHERE bp.status = ${STATUS_NORMAL}
      AND g.status = ${STATUS_NORMAL}
      AND g.name LIKE ${like}
  `)
  return [...new Set((rows.rows as Array<{ boundless_id: number }>).map((r) => num(r.boundless_id)))]
}

// 对齐 BoundlessModel::getList
export async function getBoundlessList(input: {
  page: number
  limit: number
  name: string
  isPresale: number | null
  startTime: string | null
  endTime: string | null
  categoryId: number
  goodsName: string
  minPrice: number
  maxPrice: number
  sortField: string
  sortValue: string
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const wheres: SQL[] = [sql`b.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`b.name LIKE ${`%${input.name}%`}`)
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`b.is_release = ${input.isPresale}`)
  }
  if (input.startTime) wheres.push(sql`b.create_time >= ${input.startTime}::timestamptz`)
  if (input.endTime) wheres.push(sql`b.create_time <= ${input.endTime}::timestamptz`)
  if (input.categoryId) wheres.push(sql`b.category_id = ${input.categoryId}`)
  if (input.minPrice >= 0) wheres.push(sql`b.price >= ${yuanToFen(input.minPrice)}`)
  if (input.maxPrice >= 0) wheres.push(sql`b.price <= ${yuanToFen(input.maxPrice)}`)

  if (input.goodsName) {
    const boundlessIds = await getBoundlessIdsByGoodsName(input.goodsName)
    if (boundlessIds.length === 0) {
      return { total: 0, page, limit, list: [] as Record<string, unknown>[] }
    }
    wheres.push(sql`b.boundless_id IN (${sql.join(boundlessIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const sortSql =
    input.sortField === 'price' && (input.sortValue === 'asc' || input.sortValue === 'desc')
      ? input.sortValue === 'asc'
        ? sql`b.price ASC,`
        : sql`b.price DESC,`
      : sql``

  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_boundless AS b
    LEFT JOIN mh_category AS c ON b.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      b.boundless_id, b.category_id, b.name, b.cover_pic, b.big_pic, b.price, b.vip_level,
      b.discounts_rate, b.new_user, b.hot_value, b.single_cost, b.profit, b.profit_rate,
      b.tag_text, b.tag_color, b.tag_bg_color, b.channel, b.recommend, b.weigh,
      b.is_release, b.status, b.create_time,
      c.name AS category_name
    FROM mh_boundless AS b
    LEFT JOIN mh_category AS c ON b.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY ${sortSql} b.weigh DESC, b.boundless_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => ({
    ...r,
    boundless_id: num(r.boundless_id),
    category_id: num(r.category_id),
    cover_pic: fullPic(r.cover_pic, domain),
    big_pic: fullPic(r.big_pic, domain),
    price: num(r.price),
    vip_level: num(r.vip_level),
    discounts_rate: num(r.discounts_rate),
    new_user: num(r.new_user),
    hot_value: num(r.hot_value),
    single_cost: num(r.single_cost),
    profit: num(r.profit),
    profit_rate: num(r.profit_rate),
    channel: num(r.channel),
    recommend: num(r.recommend),
    weigh: num(r.weigh),
    is_release: num(r.is_release),
    status: num(r.status),
    create_time: formatTs(r.create_time),
  }))

  return { total, page, limit, list }
}

async function getBoundlessLevelDescMap(): Promise<Record<number, string>> {
  const rows = await db
    .select({ levelKey: mhBoutique.levelKey, levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, 'boundless'))
  const map: Record<number, string> = {}
  for (const r of rows) map[Number(r.levelKey)] = r.levelName
  return map
}

// 对齐 BoundlessController::detail + BoundlessService::prizeListHandle
export async function getBoundlessDetail(boundlessId: number): Promise<Record<string, unknown>> {
  const [model] = await db.select().from(mhBoundless).where(eq(mhBoundless.boundlessId, boundlessId)).limit(1)
  if (!model) throw new BoundlessAdminError('数据不存在')

  const domain = await getSourceDomainName()
  const levelKey = await getBoundlessLevelDescMap()
  const prizeRows = await db.execute(sql`
    SELECT
      p.boundless_prize_id, p.boundless_id, p.goods_id, p.level, p.probability, p.status, p.create_time,
      g.name AS goods_name, g.cover_pic, g.price, g.cost_price, g.recovery_price, g.is_presale
    FROM mh_boundless_prize AS p
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    WHERE p.status = ${STATUS_NORMAL}
      AND g.status = ${STATUS_NORMAL}
      AND p.boundless_id = ${boundlessId}
    ORDER BY p.boundless_prize_id DESC
    LIMIT 500
  `)

  const prizeList = (prizeRows.rows as Array<Record<string, unknown>>).map((value) => ({
    boundless_prize_id: num(value.boundless_prize_id),
    boundless_id: num(value.boundless_id),
    goods_id: num(value.goods_id),
    level: num(value.level),
    probability: num(value.probability),
    status: num(value.status),
    create_time: formatTs(value.create_time),
    goods_name: value.goods_name ?? null,
    cover_pic: fullPic(value.cover_pic, domain),
    price: num(value.price),
    cost_price: num(value.cost_price),
    recovery_price: num(value.recovery_price),
    is_presale: num(value.is_presale),
    level_desc: levelKey[num(value.level)] ?? '未知',
  }))

  return {
    boundless_id: model.boundlessId,
    category_id: model.categoryId,
    name: model.name,
    cover_pic: fullPic(model.coverPic, domain),
    big_pic: fullPic(model.bigPic, domain),
    price: model.price,
    vip_level: model.vipLevel,
    discounts_rate: num(model.discountsRate),
    new_user: model.newUser,
    hot_value: model.hotValue,
    single_cost: num(model.singleCost),
    profit: num(model.profit),
    profit_rate: num(model.profitRate),
    tag_text: model.tagText,
    tag_color: model.tagColor,
    tag_bg_color: model.tagBgColor,
    channel: model.channel,
    recommend: model.recommend,
    weigh: model.weigh,
    is_release: model.isRelease,
    status: model.status,
    create_time: formatTs(model.createTime),
    prize_list: prizeList,
  }
}

// 对齐 BoundlessOrderModel::getWinningRecord + BoundlessService::winningRecordHandle
export async function getWinningRecord(input: {
  boundlessId: number
  page: number
  limit: number
  uid: number
  code: string
  nickname: string
  level: number
  goodsName: string
  userIdentity: number | null
  startTime: string
  endTime: string
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const wheres: SQL[] = [sql`bo.boundless_id = ${input.boundlessId}`]
  if (input.uid) wheres.push(sql`u.uid = ${input.uid}`)
  if (input.code) wheres.push(sql`u.code = ${input.code}`)
  if (input.nickname) wheres.push(sql`u.nickname LIKE ${`%${input.nickname}%`}`)
  if (input.level) wheres.push(sql`p.level = ${input.level}`)
  if (input.goodsName) wheres.push(sql`g.name LIKE ${`%${input.goodsName}%`}`)
  // PHP：默认 '' 且 `'' >= 0` 为真，会 where user_identity=''（MySQL 整型常当 0）
  if (input.userIdentity === null || input.userIdentity >= 0) {
    wheres.push(sql`u.user_identity = ${input.userIdentity ?? 0}`)
  }
  if (input.startTime) wheres.push(sql`bo.create_time >= ${input.startTime}::timestamptz`)
  if (input.endTime) wheres.push(sql`bo.create_time <= ${input.endTime}::timestamptz`)

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_boundless_order AS bo
    LEFT JOIN mh_user AS u ON bo.uid = u.uid
    LEFT JOIN mh_boundless_prize AS p ON bo.boundless_prize_id = p.boundless_prize_id
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      bo.boundless_order_id, bo.create_time,
      u.uid, u.nickname, u.avatar, u.code,
      g.goods_id, g.price, g.name AS goods_name, g.cover_pic, g.goods_type,
      p.level
    FROM mh_boundless_order AS bo
    LEFT JOIN mh_user AS u ON bo.uid = u.uid
    LEFT JOIN mh_boundless_prize AS p ON bo.boundless_prize_id = p.boundless_prize_id
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    WHERE ${whereSql}
    ORDER BY bo.boundless_order_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const levelKey = await getBoundlessLevelDescMap()
  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => ({
    boundless_order_id: num(r.boundless_order_id),
    create_time: formatTs(r.create_time),
    uid: num(r.uid),
    nickname: r.nickname ?? null,
    avatar: fullPic(r.avatar, domain),
    code: r.code ?? null,
    goods_id: num(r.goods_id),
    price: num(r.price),
    goods_name: r.goods_name ?? null,
    cover_pic: fullPic(r.cover_pic, domain),
    goods_type: num(r.goods_type),
    level: num(r.level),
    level_desc: levelKey[num(r.level)] ?? '未知',
  }))

  return { total, page, limit, list }
}

// 供统计用：对齐 BoundlessModel::getAllBoundlessList
export async function getAllBoundlessListBase(input: {
  page: number
  limit: number
  name: string
  isPresale: number | null
  categoryId: number
  goodsName: string
  minPrice: number
  maxPrice: number
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const wheres: SQL[] = [sql`b.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`b.name LIKE ${`%${input.name}%`}`)
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`b.is_release = ${input.isPresale}`)
  }
  if (input.categoryId) wheres.push(sql`b.category_id = ${input.categoryId}`)
  if (input.minPrice >= 0) wheres.push(sql`b.price >= ${yuanToFen(input.minPrice)}`)
  if (input.maxPrice >= 0) wheres.push(sql`b.price <= ${yuanToFen(input.maxPrice)}`)
  if (input.goodsName) {
    const boundlessIds = await getBoundlessIdsByGoodsName(input.goodsName)
    if (boundlessIds.length === 0) {
      return { total: 0, page, limit, list: [] as Array<{ boundless_id: number, name: string }> }
    }
    wheres.push(sql`b.boundless_id IN (${sql.join(boundlessIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_boundless AS b
    LEFT JOIN mh_category AS c ON b.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)
  const listRes = await db.execute(sql`
    SELECT b.boundless_id, b.name
    FROM mh_boundless AS b
    LEFT JOIN mh_category AS c ON b.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY b.weigh DESC, b.boundless_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)
  const list = (listRes.rows as Array<{ boundless_id: number, name: string }>).map((r) => ({
    boundless_id: num(r.boundless_id),
    name: r.name,
  }))
  return { total, page, limit, list }
}
