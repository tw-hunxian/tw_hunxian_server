import { eq, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhTouch } from '@/db/schema'
import {
  TouchAdminError,
  formatTs,
  num,
  STATUS_NORMAL,
} from '@/lib/admin/touch-shared'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'

export { TouchAdminError }

function fullPic(path: unknown, domain: string): string {
  const raw = path != null ? String(path) : ''
  return raw ? getFullPath(raw, domain) : ''
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

async function getTouchIdsByGoodsName(goodsName: string): Promise<number[]> {
  const like = `%${goodsName}%`
  const rows = await db.execute(sql`
    SELECT tp.touch_id
    FROM mh_touch_prize AS tp
    LEFT JOIN mh_goods AS g ON tp.goods_id = g.goods_id
    WHERE tp.status = ${STATUS_NORMAL}
      AND g.status = ${STATUS_NORMAL}
      AND g.name LIKE ${like}
  `)
  return [...new Set((rows.rows as Array<{ touch_id: number }>).map((r) => num(r.touch_id)))]
}

// 对齐 TouchModel::getList
export async function getTouchList(input: {
  page: number
  limit: number
  name: string
  isPresale: number | null
  startTime: string | null
  endTime: string | null
  categoryId: number
  goodsName: string
  sortField: string
  sortValue: string
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const wheres: SQL[] = [sql`t.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`t.name LIKE ${`%${input.name}%`}`)
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`t.is_release = ${input.isPresale}`)
  }
  if (input.startTime) wheres.push(sql`t.create_time >= ${input.startTime}::timestamptz`)
  if (input.endTime) wheres.push(sql`t.create_time <= ${input.endTime}::timestamptz`)
  if (input.categoryId) wheres.push(sql`t.category_id = ${input.categoryId}`)

  if (input.goodsName) {
    const touchIds = await getTouchIdsByGoodsName(input.goodsName)
    if (touchIds.length === 0) {
      return { total: 0, page, limit, list: [] as Record<string, unknown>[] }
    }
    wheres.push(sql`t.touch_id IN (${sql.join(touchIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const sortSql =
    input.sortField === 'price' && (input.sortValue === 'asc' || input.sortValue === 'desc')
      ? input.sortValue === 'asc'
        ? sql`t.price ASC,`
        : sql`t.price DESC,`
      : sql``

  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_touch AS t
    LEFT JOIN mh_category AS c ON t.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      t.touch_id, t.category_id, t.name, t.cover_pic, t.big_pic, t.price, t.vip_level,
      t.discounts_rate, t.new_user, t.hot_value, t.single_cost, t.profit, t.profit_rate,
      t.tag_text, t.tag_color, t.tag_bg_color, t.channel, t.recommend, t.weigh,
      t.is_release, t.status, t.create_time,
      c.name AS category_name
    FROM mh_touch AS t
    LEFT JOIN mh_category AS c ON t.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY ${sortSql} t.weigh DESC, t.touch_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => ({
    ...r,
    touch_id: num(r.touch_id),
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

// 对齐 TouchController::detail + TouchPrizeModel::getList（按 touch_num 升序）
export async function getTouchDetail(touchId: number): Promise<Record<string, unknown>> {
  const [model] = await db.select().from(mhTouch).where(eq(mhTouch.touchId, touchId)).limit(1)
  if (!model) throw new TouchAdminError('数据不存在')

  const domain = await getSourceDomainName()
  const prizeRows = await db.execute(sql`
    SELECT
      p.touch_prize_id, p.touch_id, p.goods_id, p.touch_num, p.status, p.create_time,
      g.name AS goods_name, g.cover_pic, g.price, g.cost_price, g.recovery_price, g.is_presale
    FROM mh_touch_prize AS p
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    WHERE p.status = ${STATUS_NORMAL}
      AND g.status = ${STATUS_NORMAL}
      AND p.touch_id = ${touchId}
    ORDER BY p.touch_num ASC
    LIMIT 500
  `)

  const prizeList = (prizeRows.rows as Array<Record<string, unknown>>).map((value) => ({
    touch_prize_id: num(value.touch_prize_id),
    touch_id: num(value.touch_id),
    goods_id: num(value.goods_id),
    touch_num: num(value.touch_num),
    status: num(value.status),
    create_time: formatTs(value.create_time),
    goods_name: value.goods_name ?? null,
    cover_pic: fullPic(value.cover_pic, domain),
    price: num(value.price),
    cost_price: num(value.cost_price),
    recovery_price: num(value.recovery_price),
    is_presale: num(value.is_presale),
  }))

  return {
    touch_id: model.touchId,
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

// 对齐 TouchOrderModel::getWinningRecord（touch_num 筛选；无 level）
export async function getWinningRecord(input: {
  touchId: number
  page: number
  limit: number
  uid: number
  code: string
  nickname: string
  touchNum: number
  goodsName: string
  userIdentity: number | null
  startTime: string
  endTime: string
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const wheres: SQL[] = [sql`to_ord.touch_id = ${input.touchId}`]
  if (input.uid) wheres.push(sql`u.uid = ${input.uid}`)
  if (input.code) wheres.push(sql`u.code = ${input.code}`)
  if (input.nickname) wheres.push(sql`u.nickname LIKE ${`%${input.nickname}%`}`)
  if (input.touchNum >= 0) wheres.push(sql`p.touch_num = ${input.touchNum}`)
  if (input.goodsName) wheres.push(sql`g.name LIKE ${`%${input.goodsName}%`}`)
  // PHP：默认 '' 且 `'' >= 0` 为真，会 where user_identity=''（MySQL 整型常当 0）
  if (input.userIdentity === null || input.userIdentity >= 0) {
    wheres.push(sql`u.user_identity = ${input.userIdentity ?? 0}`)
  }
  if (input.startTime) wheres.push(sql`to_ord.create_time >= ${input.startTime}::timestamptz`)
  if (input.endTime) wheres.push(sql`to_ord.create_time <= ${input.endTime}::timestamptz`)

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_touch_order AS to_ord
    LEFT JOIN mh_user AS u ON to_ord.uid = u.uid
    LEFT JOIN mh_touch_prize AS p ON to_ord.touch_prize_id = p.touch_prize_id
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      to_ord.touch_order_id, to_ord.create_time,
      u.uid, u.nickname, u.avatar, u.code,
      g.goods_id, g.price, g.name AS goods_name, g.cover_pic, g.goods_type,
      p.touch_num
    FROM mh_touch_order AS to_ord
    LEFT JOIN mh_user AS u ON to_ord.uid = u.uid
    LEFT JOIN mh_touch_prize AS p ON to_ord.touch_prize_id = p.touch_prize_id
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    WHERE ${whereSql}
    ORDER BY to_ord.touch_order_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => ({
    touch_order_id: num(r.touch_order_id),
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
    touch_num: num(r.touch_num),
  }))

  return { total, page, limit, list }
}

// 供统计用：对齐 TouchModel::getAllTouchList
export async function getAllTouchListBase(input: {
  page: number
  limit: number
  name: string
  isPresale: number | null
  categoryId: number
  goodsName: string
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const wheres: SQL[] = [sql`t.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`t.name LIKE ${`%${input.name}%`}`)
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`t.is_release = ${input.isPresale}`)
  }
  if (input.categoryId) wheres.push(sql`t.category_id = ${input.categoryId}`)
  if (input.goodsName) {
    const touchIds = await getTouchIdsByGoodsName(input.goodsName)
    if (touchIds.length === 0) {
      return { total: 0, page, limit, list: [] as Array<{ touch_id: number, name: string }> }
    }
    wheres.push(sql`t.touch_id IN (${sql.join(touchIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_touch AS t
    LEFT JOIN mh_category AS c ON t.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)
  const listRes = await db.execute(sql`
    SELECT t.touch_id, t.name
    FROM mh_touch AS t
    LEFT JOIN mh_category AS c ON t.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY t.weigh DESC, t.touch_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)
  const list = (listRes.rows as Array<{ touch_id: number, name: string }>).map((r) => ({
    touch_id: num(r.touch_id),
    name: r.name,
  }))
  return { total, page, limit, list }
}
