import { eq, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhBoutique, mhGoldenkey, mhGoods } from '@/db/schema'
import {
  GoldenkeyAdminError,
  formatTs,
  num,
  STATUS_NORMAL,
} from '@/lib/admin/goldenkey-shared'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'

export { GoldenkeyAdminError }

function fullPic(path: unknown, domain: string): string {
  const raw = path != null ? String(path) : ''
  return raw ? getFullPath(raw, domain) : ''
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

async function getGoldenkeyIdsByGoodsName(goodsName: string): Promise<number[]> {
  const like = `%${goodsName}%`
  const rows = await db.execute(sql`
    SELECT gp.goldenkey_id
    FROM mh_goldenkey_prize AS gp
    LEFT JOIN mh_goods AS g ON gp.goods_id = g.goods_id
    WHERE gp.status = ${STATUS_NORMAL}
      AND g.status = ${STATUS_NORMAL}
      AND g.name LIKE ${like}
  `)
  return [...new Set((rows.rows as Array<{ goldenkey_id: number }>).map((r) => num(r.goldenkey_id)))]
}

// 对齐 GoldenkeyModel::getList
export async function getGoldenkeyList(input: {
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

  const wheres: SQL[] = [sql`g.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`g.name LIKE ${`%${input.name}%`}`)
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`g.is_release = ${input.isPresale}`)
  }
  if (input.startTime) wheres.push(sql`g.create_time >= ${input.startTime}::timestamptz`)
  if (input.endTime) wheres.push(sql`g.create_time <= ${input.endTime}::timestamptz`)
  if (input.categoryId) wheres.push(sql`g.category_id = ${input.categoryId}`)

  if (input.goodsName) {
    const goldenkeyIds = await getGoldenkeyIdsByGoodsName(input.goodsName)
    if (goldenkeyIds.length === 0) {
      return { total: 0, page, limit, list: [] as Record<string, unknown>[] }
    }
    wheres.push(sql`g.goldenkey_id IN (${sql.join(goldenkeyIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const sortSql =
    input.sortField === 'price' && (input.sortValue === 'asc' || input.sortValue === 'desc')
      ? input.sortValue === 'asc'
        ? sql`g.price ASC,`
        : sql`g.price DESC,`
      : sql``

  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_goldenkey AS g
    LEFT JOIN mh_category AS c ON g.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      g.goldenkey_id, g.category_id, g.name, g.cover_pic, g.big_pic, g.price, g.vip_level,
      g.discounts_rate, g.new_user, g.hot_value, g.single_cost, g.profit, g.profit_rate,
      g.tag_text, g.tag_color, g.tag_bg_color, g.channel, g.recommend, g.weigh,
      g.is_release, g.status, g.create_time,
      c.name AS category_name
    FROM mh_goldenkey AS g
    LEFT JOIN mh_category AS c ON g.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY ${sortSql} g.weigh DESC, g.goldenkey_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => ({
    ...r,
    goldenkey_id: num(r.goldenkey_id),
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

async function getGoldenkeyLevelDescMap(): Promise<Record<number, string>> {
  const rows = await db
    .select({ levelKey: mhBoutique.levelKey, levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, 'goldenkey'))
  const map: Record<number, string> = {}
  for (const r of rows) map[Number(r.levelKey)] = r.levelName
  return map
}

// 对齐 GoldenkeyController::detail + GoldenkeyService::prizeListHandle
export async function getDetail(goldenkeyId: number): Promise<Record<string, unknown>> {
  const [model] = await db.select().from(mhGoldenkey).where(eq(mhGoldenkey.goldenkeyId, goldenkeyId)).limit(1)
  if (!model) throw new GoldenkeyAdminError('数据不存在')

  const domain = await getSourceDomainName()
  const levelKey = await getGoldenkeyLevelDescMap()

  const probRows = await db.execute(sql`
    SELECT
      goldenkey_probability_id, goldenkey_id, level, probability,
      is_open_upgrade, upper_limit_float, lower_limit_float, status, create_time
    FROM mh_goldenkey_probability
    WHERE goldenkey_id = ${goldenkeyId}
      AND status = ${STATUS_NORMAL}
  `)
  const goldenkeyList = (probRows.rows as Array<Record<string, unknown>>).map((r) => ({
    goldenkey_probability_id: num(r.goldenkey_probability_id),
    goldenkey_id: num(r.goldenkey_id),
    level: num(r.level),
    probability: num(r.probability),
    is_open_upgrade: num(r.is_open_upgrade),
    upper_limit_float: num(r.upper_limit_float),
    lower_limit_float: num(r.lower_limit_float),
    status: num(r.status),
    create_time: formatTs(r.create_time),
  }))

  const prizeRows = await db.execute(sql`
    SELECT
      p.goldenkey_prize_id, p.goldenkey_id, p.goods_id, p.level, p.probability, p.status, p.create_time,
      g.name AS goods_name, g.cover_pic, g.price, g.cost_price, g.recovery_price, g.is_presale
    FROM mh_goldenkey_prize AS p
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    WHERE p.status = ${STATUS_NORMAL}
      AND g.status = ${STATUS_NORMAL}
      AND p.goldenkey_id = ${goldenkeyId}
    ORDER BY p.goldenkey_prize_id DESC
    LIMIT 200
  `)

  const prizeList = (prizeRows.rows as Array<Record<string, unknown>>).map((value) => ({
    goldenkey_prize_id: num(value.goldenkey_prize_id),
    goldenkey_id: num(value.goldenkey_id),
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
    goldenkey_id: model.goldenkeyId,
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
    goldenkey_list: goldenkeyList,
    prize_list: prizeList,
  }
}

// 对齐 GoldenkeyOrderModel::getWinningRecord + GoldenkeyService::winningRecordHandle
export async function getWinningRecord(input: {
  goldenkeyId: number
  page: number
  limit: number
  uid: number
  code: string
  nickname: string
  level: number
  goodsName: string
  isUp: number
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const wheres: SQL[] = [
    sql`go.goldenkey_id = ${input.goldenkeyId}`,
    sql`go.status = ${STATUS_NORMAL}`,
  ]
  if (input.uid) wheres.push(sql`u.uid = ${input.uid}`)
  if (input.code) wheres.push(sql`u.code = ${input.code}`)
  if (input.nickname) wheres.push(sql`u.nickname LIKE ${`%${input.nickname}%`}`)
  if (input.level) wheres.push(sql`p.level = ${input.level}`)
  if (input.goodsName) wheres.push(sql`g.name LIKE ${`%${input.goodsName}%`}`)

  let joinSql = sql``
  if (input.isUp === 1) {
    // 升级：join 升级记录
    joinSql = sql`JOIN mh_goldenkey_record AS gr ON go.goldenkey_order_id = gr.convert_goldenkey_order_id`
  } else if (input.isUp === 2) {
    // 未升级：排除 is_upgrade=1 的 convert 订单
    wheres.push(sql`go.goldenkey_order_id NOT IN (
      SELECT convert_goldenkey_order_id FROM mh_goldenkey_record WHERE is_upgrade = 1
    )`)
  }

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_goldenkey_order AS go
    LEFT JOIN mh_user AS u ON go.uid = u.uid
    LEFT JOIN mh_goldenkey_prize AS p ON go.goldenkey_prize_id = p.goldenkey_prize_id
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    ${joinSql}
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      go.goldenkey_order_id, go.create_time,
      u.uid, u.nickname, u.avatar, u.code,
      g.goods_id, g.price, g.name AS goods_name, g.cover_pic,
      p.level
    FROM mh_goldenkey_order AS go
    LEFT JOIN mh_user AS u ON go.uid = u.uid
    LEFT JOIN mh_goldenkey_prize AS p ON go.goldenkey_prize_id = p.goldenkey_prize_id
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    ${joinSql}
    WHERE ${whereSql}
    ORDER BY go.goldenkey_order_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const levelKey = await getGoldenkeyLevelDescMap()
  const list: Array<Record<string, unknown>> = []

  for (const r of listRes.rows as Array<Record<string, unknown>>) {
    const item: Record<string, unknown> = {
      goldenkey_order_id: num(r.goldenkey_order_id),
      create_time: formatTs(r.create_time),
      uid: num(r.uid),
      nickname: r.nickname ?? null,
      avatar: fullPic(r.avatar, domain),
      code: r.code ?? null,
      goods_id: num(r.goods_id),
      price: num(r.price),
      goods_name: r.goods_name ?? null,
      cover_pic: fullPic(r.cover_pic, domain),
      level: num(r.level),
      level_desc: levelKey[num(r.level)] ?? '未知',
      old_goods_name: '',
      old_goods_id: '',
      old_price: '',
      old_cover_pic: '',
    }

    // is_up!=2 时查升级前商品（对齐 winningRecordHandle）
    if (input.isUp !== 2) {
      const oldRes = await db.execute(sql`
        SELECT upgrade_goods_id
        FROM mh_goldenkey_record
        WHERE is_upgrade = 1
          AND convert_goldenkey_order_id = ${num(r.goldenkey_order_id)}
        LIMIT 1
      `)
      const oldGoodsId = num((oldRes.rows[0] as { upgrade_goods_id?: unknown } | undefined)?.upgrade_goods_id)
      if (oldGoodsId) {
        const [oldGoods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, oldGoodsId)).limit(1)
        if (oldGoods) {
          item.old_goods_name = oldGoods.name
          item.old_goods_id = oldGoods.goodsId
          item.old_price = oldGoods.price
          item.old_cover_pic = fullPic(oldGoods.coverPic, domain)
        }
      }
    }

    list.push(item)
  }

  return { total, page, limit, list }
}

// 供统计用：对齐 GoldenkeyModel::getAllGoldenkeyList
export async function getAllGoldenkeyListBase(input: {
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

  const wheres: SQL[] = [sql`g.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`g.name LIKE ${`%${input.name}%`}`)
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`g.is_release = ${input.isPresale}`)
  }
  if (input.categoryId) wheres.push(sql`g.category_id = ${input.categoryId}`)
  if (input.goodsName) {
    const goldenkeyIds = await getGoldenkeyIdsByGoodsName(input.goodsName)
    if (goldenkeyIds.length === 0) {
      return { total: 0, page, limit, list: [] as Array<{ goldenkey_id: number, name: string }> }
    }
    wheres.push(sql`g.goldenkey_id IN (${sql.join(goldenkeyIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_goldenkey AS g
    LEFT JOIN mh_category AS c ON g.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)
  const listRes = await db.execute(sql`
    SELECT g.goldenkey_id, g.name
    FROM mh_goldenkey AS g
    LEFT JOIN mh_category AS c ON g.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY g.weigh DESC, g.goldenkey_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)
  const list = (listRes.rows as Array<{ goldenkey_id: number, name: string }>).map((r) => ({
    goldenkey_id: num(r.goldenkey_id),
    name: r.name,
  }))
  return { total, page, limit, list }
}
