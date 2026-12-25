import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoutique,
  mhGoods,
  mhLimited,
  mhLimitedBox,
} from '@/db/schema'
import {
  formatTs,
  LIMITED_BOX_NAME,
  LIMITED_NAME,
  LimitedAdminError,
  num,
  STATUS_NORMAL,
} from '@/lib/admin/limited-shared'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'

export { LimitedAdminError }

function fullPic(path: unknown, domain: string): string {
  const raw = path != null ? String(path) : ''
  return raw ? getFullPath(raw, domain) : ''
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

async function getLimitedIdsByGoodsName(goodsName: string): Promise<number[]> {
  const like = `%${goodsName}%`
  const prizeRows = await db.execute(sql`
    SELECT lp.limited_id
    FROM mh_limited_prize AS lp
    LEFT JOIN mh_goods AS g ON lp.goods_id = g.goods_id
    WHERE g.status = ${STATUS_NORMAL} AND g.name LIKE ${like}
  `)
  const globalRows = await db.execute(sql`
    SELECT DISTINCT lb.limited_id
    FROM mh_limited_box AS lb
    JOIN mh_goods AS g ON EXISTS (
      SELECT 1 FROM jsonb_array_elements(
        CASE WHEN lb.global_data IS NOT NULL AND lb.global_data <> '' THEN lb.global_data::jsonb ELSE '[]'::jsonb END
      ) elem
      WHERE (elem ->> 'goods_id')::bigint = g.goods_id
    )
    WHERE g.status = ${STATUS_NORMAL}
      AND g.name LIKE ${like}
      AND lb.global_data IS NOT NULL AND lb.global_data <> ''
  `)
  const specialQueries = [
    sql`
      SELECT DISTINCT lb.limited_id
      FROM mh_limited_box AS lb
      JOIN mh_goods AS g ON (lb.first_data::jsonb ->> 'goods_id')::bigint = g.goods_id
      WHERE g.status = ${STATUS_NORMAL} AND g.name LIKE ${like}
        AND lb.first_data IS NOT NULL AND lb.first_data <> ''
    `,
    sql`
      SELECT DISTINCT lb.limited_id
      FROM mh_limited_box AS lb
      JOIN mh_goods AS g ON (lb.last_data::jsonb ->> 'goods_id')::bigint = g.goods_id
      WHERE g.status = ${STATUS_NORMAL} AND g.name LIKE ${like}
        AND lb.last_data IS NOT NULL AND lb.last_data <> ''
    `,
    sql`
      SELECT DISTINCT lb.limited_id
      FROM mh_limited_box AS lb
      JOIN mh_goods AS g ON (lb.pressure_data::jsonb ->> 'goods_id')::bigint = g.goods_id
      WHERE g.status = ${STATUS_NORMAL} AND g.name LIKE ${like}
        AND lb.pressure_data IS NOT NULL AND lb.pressure_data <> ''
    `,
  ]
  const specialIds: number[] = []
  for (const q of specialQueries) {
    const rows = await db.execute(q)
    for (const r of rows.rows as Array<{ limited_id: number }>) {
      specialIds.push(num(r.limited_id))
    }
  }
  const ids = [
    ...(prizeRows.rows as Array<{ limited_id: number }>).map((r) => num(r.limited_id)),
    ...(globalRows.rows as Array<{ limited_id: number }>).map((r) => num(r.limited_id)),
    ...specialIds,
  ]
  return [...new Set(ids)]
}

// 对齐 LimitedModel::getList
export async function getLimitedList(input: {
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

  const wheres: SQL[] = [sql`l.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`l.name LIKE ${`%${input.name}%`}`)
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`l.is_release = ${input.isPresale}`)
  }
  if (input.startTime) wheres.push(sql`l.create_time >= ${input.startTime}::timestamptz`)
  if (input.endTime) wheres.push(sql`l.create_time <= ${input.endTime}::timestamptz`)
  if (input.categoryId) wheres.push(sql`l.category_id = ${input.categoryId}`)

  if (input.goodsName) {
    const limitedIds = await getLimitedIdsByGoodsName(input.goodsName)
    if (limitedIds.length === 0) {
      return { total: 0, page, limit, list: [] as Record<string, unknown>[] }
    }
    wheres.push(sql`l.limited_id IN (${sql.join(limitedIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const sortSql =
    input.sortField === 'price' && (input.sortValue === 'asc' || input.sortValue === 'desc')
      ? input.sortValue === 'asc'
        ? sql`l.price ASC,`
        : sql`l.price DESC,`
      : sql``

  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_limited AS l
    LEFT JOIN mh_category AS c ON l.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      l.limited_id, l.category_id, l.name, l.cover_pic, l.big_pic, l.price, l.vip_level,
      l.discounts_rate, l.new_user, l.hot_value, l.tag_text, l.tag_color, l.tag_bg_color,
      l.channel, l.num, l.limit_num, l.total_cost, l.profit, l.profit_rate, l.sales,
      l.recommend, l.weigh, l.is_release, l.status, l.create_time,
      c.name AS category_name
    FROM mh_limited AS l
    LEFT JOIN mh_category AS c ON l.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY ${sortSql} l.weigh DESC, l.limited_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName() // 列表直接回完整封面 URL，避免 admin 依赖未刷新的 sysInit
  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => ({
    ...r,
    limited_id: num(r.limited_id),
    category_id: num(r.category_id),
    cover_pic: fullPic(r.cover_pic, domain),
    big_pic: fullPic(r.big_pic, domain),
    price: num(r.price),
    vip_level: num(r.vip_level),
    discounts_rate: num(r.discounts_rate),
    new_user: num(r.new_user),
    hot_value: num(r.hot_value),
    channel: num(r.channel),
    num: num(r.num),
    limit_num: num(r.limit_num),
    total_cost: num(r.total_cost),
    profit: num(r.profit),
    profit_rate: num(r.profit_rate),
    sales: num(r.sales),
    recommend: num(r.recommend),
    weigh: num(r.weigh),
    is_release: num(r.is_release),
    status: num(r.status),
    create_time: formatTs(r.create_time),
  }))

  return { total, page, limit, list }
}

async function getLimitedLevelDescMap(): Promise<Record<number, string>> {
  const rows = await db
    .select({ levelKey: mhBoutique.levelKey, levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, 'limited'))
  const map: Record<number, string> = {}
  for (const r of rows) map[Number(r.levelKey)] = r.levelName
  return map
}

async function loadGoodsBrief(goodsId: number) {
  const [goods] = await db
    .select({
      goods_id: mhGoods.goodsId,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
    })
    .from(mhGoods)
    .where(eq(mhGoods.goodsId, goodsId))
    .limit(1)
  return goods ?? null
}

// 对齐 LimitedService::detailHandle
export async function getLimitedDetail(limitedId: number): Promise<Record<string, unknown>> {
  const [model] = await db.select().from(mhLimited).where(eq(mhLimited.limitedId, limitedId)).limit(1)
  if (!model) throw new LimitedAdminError(`${LIMITED_NAME}未找到`)

  const domain = await getSourceDomainName()
  let globalData: unknown[] = []
  let firstData: unknown = []
  let lastData: unknown = []
  let pressureData: unknown = []

  const [limitedBox] = await db
    .select()
    .from(mhLimitedBox)
    .where(eq(mhLimitedBox.limitedId, limitedId))
    .limit(1)

  if (limitedBox) {
    if (limitedBox.globalData) {
      try {
        const parsed = JSON.parse(limitedBox.globalData) as Array<{ goods_id: number, num: number }>
        globalData = []
        for (const val of parsed) {
          const goods = await loadGoodsBrief(Number(val.goods_id))
          globalData.push({
            ...val,
            num: Number(val.num),
            name: goods?.name ?? '未知',
            cover_pic: fullPic(goods?.cover_pic, domain),
            price: goods?.price ?? 0,
            cost_price: goods?.cost_price ?? 0,
            recovery_price: goods?.recovery_price ?? 0,
          })
        }
      } catch { globalData = [] }
    }
    if (limitedBox.firstData) {
      try {
        const parsed = JSON.parse(limitedBox.firstData) as { goods_id: number }
        const goods = await loadGoodsBrief(Number(parsed.goods_id))
        firstData = goods
          ? { ...goods, cover_pic: fullPic(goods.cover_pic, domain) }
          : []
      } catch { firstData = [] }
    }
    if (limitedBox.lastData) {
      try {
        const parsed = JSON.parse(limitedBox.lastData) as { goods_id: number }
        const goods = await loadGoodsBrief(Number(parsed.goods_id))
        lastData = goods
          ? { ...goods, cover_pic: fullPic(goods.cover_pic, domain) }
          : []
      } catch { lastData = [] }
    }
    if (limitedBox.pressureData) {
      try {
        const parsed = JSON.parse(limitedBox.pressureData) as { goods_id: number }
        const goods = await loadGoodsBrief(Number(parsed.goods_id))
        pressureData = goods
          ? { ...goods, cover_pic: fullPic(goods.cover_pic, domain) }
          : []
      } catch { pressureData = [] }
    }
  }

  const levelKey = await getLimitedLevelDescMap()
  const prizeRows = await db.execute(sql`
    SELECT
      p.goods_id, p.level, p.probability, p.num,
      g.name, g.cover_pic, g.price, g.cost_price, g.recovery_price
    FROM mh_limited_prize AS p
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    WHERE p.limited_id = ${limitedId}
    ORDER BY p.limited_prize_id ASC
  `)
  const prizeList = (prizeRows.rows as Array<Record<string, unknown>>).map((value) => ({
    goods_id: num(value.goods_id),
    level: num(value.level),
    probability: num(value.probability),
    num: num(value.num),
    name: value.name ?? null,
    cover_pic: fullPic(value.cover_pic, domain),
    price: num(value.price),
    cost_price: num(value.cost_price),
    recovery_price: num(value.recovery_price),
    level_desc: levelKey[num(value.level)] ?? '未知',
  }))

  return {
    limited_id: model.limitedId,
    category_id: model.categoryId,
    name: model.name,
    cover_pic: fullPic(model.coverPic, domain),
    big_pic: fullPic(model.bigPic, domain),
    price: model.price,
    vip_level: model.vipLevel,
    discounts_rate: num(model.discountsRate),
    new_user: model.newUser,
    hot_value: model.hotValue,
    tag_text: model.tagText,
    tag_color: model.tagColor,
    tag_bg_color: model.tagBgColor,
    channel: model.channel,
    num: model.num,
    limit_num: model.limitNum,
    total_cost: num(model.totalCost),
    profit: num(model.profit),
    profit_rate: num(model.profitRate),
    sales: model.sales,
    recommend: model.recommend,
    weigh: model.weigh,
    is_release: model.isRelease,
    status: model.status,
    create_time: formatTs(model.createTime),
    global_data: globalData,
    first_data: firstData,
    last_data: lastData,
    pressure_data: pressureData,
    prize_list: prizeList,
  }
}

type SpecialPrizeRow = {
  cover_pic?: string
  name?: string
  probability: string
  level: number
  num: number
  stock: number
}

function mergeSpecialPrize(
  resData: SpecialPrizeRow[],
  data: { goods_id?: number, level?: number, num?: number, send_status?: number } | null | undefined,
  goodsData: Array<{ goods_id: number, name: string, cover_pic: string }>,
  i: number,
): SpecialPrizeRow[] {
  if (data && Number(data.goods_id) === goodsData[i].goods_id) {
    resData[i] = {
      cover_pic: goodsData[i].cover_pic,
      name: goodsData[i].name,
      probability: ' - ',
      level: Number(data.level ?? 0),
      num: Number(data.num ?? 0),
      stock: Number(data.send_status ?? 0) > 0 ? 0 : Number(data.num ?? 0),
    }
  }
  return resData
}

function getSpecialPrizeList(box: typeof mhLimitedBox.$inferSelect, goodsList: Array<{ goods_id: number, name: string, cover_pic: string }>) {
  let specialPrizeList: SpecialPrizeRow[] = []
  let suSpecialPrizeNum = 0
  let totalSpecialPrizeNum = 0

  const globalData = box.globalData ? (JSON.parse(box.globalData) as Array<{ goods_id: number, num?: number, level?: number, send_status?: number }>) : []
  const firstData = box.firstData ? (JSON.parse(box.firstData) as { goods_id: number, num?: number, level?: number, send_status?: number }) : null
  const lastData = box.lastData ? (JSON.parse(box.lastData) as { goods_id: number, num?: number, level?: number, send_status?: number }) : null
  const pressureData = box.pressureData ? (JSON.parse(box.pressureData) as { goods_id: number, num?: number, level?: number, send_status?: number }) : null

  for (let i = 0; i < goodsList.length; i++) {
    specialPrizeList = mergeSpecialPrize(specialPrizeList, firstData, goodsList, i)
    specialPrizeList = mergeSpecialPrize(specialPrizeList, lastData, goodsList, i)
    specialPrizeList = mergeSpecialPrize(specialPrizeList, pressureData, goodsList, i)
    if (globalData.length) {
      for (const g of globalData) {
        specialPrizeList = mergeSpecialPrize(specialPrizeList, g, goodsList, i)
      }
    }
    suSpecialPrizeNum += specialPrizeList[i]?.stock ?? 0
    totalSpecialPrizeNum += specialPrizeList[i]?.num ?? 0
  }

  return {
    special_prize_list: specialPrizeList,
    su_special_prize_num: suSpecialPrizeNum,
    total_special_prize_num: totalSpecialPrizeNum,
  }
}

// 对齐 LimitedService::boxDetailHandle
export async function getLimitedBoxDetail(limitedId: number, limitedBoxId: number) {
  const [limitedModel] = await db.select().from(mhLimited).where(eq(mhLimited.limitedId, limitedId)).limit(1)
  if (!limitedModel) throw new LimitedAdminError(`${LIMITED_NAME}未找到`)

  let box: typeof mhLimitedBox.$inferSelect | undefined
  if (limitedBoxId) {
    const [row] = await db
      .select()
      .from(mhLimitedBox)
      .where(and(eq(mhLimitedBox.limitedId, limitedId), eq(mhLimitedBox.limitedBoxId, limitedBoxId)))
      .limit(1)
    box = row
  } else {
    const [row] = await db
      .select()
      .from(mhLimitedBox)
      .where(eq(mhLimitedBox.limitedId, limitedId))
      .orderBy(asc(mhLimitedBox.boxNum))
      .limit(1)
    box = row
  }
  if (!box) throw new LimitedAdminError(`${LIMITED_BOX_NAME}未找到`)

  const domain = await getSourceDomainName()
  const prizeRows = await db.execute(sql`
    SELECT a.stock, p.limited_prize_id, p.level, p.probability, p.num, g.name, g.cover_pic
    FROM mh_limited_association AS a
    LEFT JOIN mh_limited_prize AS p ON a.limited_prize_id = p.limited_prize_id
    LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
    WHERE a.limited_box_id = ${box.limitedBoxId}
  `)
  const prizeList = (prizeRows.rows as Array<Record<string, unknown>>).map((r) => ({
    stock: num(r.stock),
    limited_prize_id: num(r.limited_prize_id),
    level: num(r.level),
    probability: num(r.probability),
    num: num(r.num),
    name: r.name ?? null,
    cover_pic: fullPic(r.cover_pic, domain),
  }))

  const limitedBoxes = await db
    .select({ limitedBoxId: mhLimitedBox.limitedBoxId, boxNum: mhLimitedBox.boxNum })
    .from(mhLimitedBox)
    .where(eq(mhLimitedBox.limitedId, limitedId))
    .orderBy(asc(mhLimitedBox.boxNum))

  const boxList = limitedBoxes.map((v) => ({
    limited_box_id: v.limitedBoxId,
    box_num: v.boxNum,
    current_page: v.limitedBoxId === box!.limitedBoxId,
  }))

  let totalPrizeNum = 0
  let suPrizeNum = 0
  for (const val of prizeList) {
    totalPrizeNum += val.num
    suPrizeNum += val.stock
  }

  const goodsIds: number[] = []
  try {
    if (box.globalData) {
      for (const g of JSON.parse(box.globalData) as Array<{ goods_id: number }>) {
        goodsIds.push(Number(g.goods_id))
      }
    }
    if (box.firstData) goodsIds.push(Number((JSON.parse(box.firstData) as { goods_id: number }).goods_id))
    if (box.lastData) goodsIds.push(Number((JSON.parse(box.lastData) as { goods_id: number }).goods_id))
    if (box.pressureData) goodsIds.push(Number((JSON.parse(box.pressureData) as { goods_id: number }).goods_id))
  } catch { /* 脏 JSON */ }

  let specialPrizeData = {
    special_prize_list: [] as SpecialPrizeRow[],
    su_special_prize_num: 0,
    total_special_prize_num: 0,
  }
  if (goodsIds.length) {
    const goodsList = await db
      .select({
        goods_id: mhGoods.goodsId,
        name: mhGoods.name,
        cover_pic: mhGoods.coverPic,
      })
      .from(mhGoods)
      .where(inArray(mhGoods.goodsId, goodsIds))
    try {
      specialPrizeData = getSpecialPrizeList(box, goodsList)
    } catch { /* 脏 JSON */ }
  }

  totalPrizeNum += specialPrizeData.total_special_prize_num
  suPrizeNum += specialPrizeData.su_special_prize_num

  const specialPrizeList = specialPrizeData.special_prize_list.map((row) => ({
    ...row,
    cover_pic: fullPic(row.cover_pic, domain),
  }))

  return {
    prize_list: prizeList,
    special_prize_list: specialPrizeList,
    box_detail: {
      total_prize_num: totalPrizeNum,
      su_prize_num: suPrizeNum,
      box_num: limitedModel.num,
    },
    box_list: boxList,
  }
}

// 对齐 LimitedOrderModel::getWinningList
export async function getWinningRecord(limitedBoxId: number, page: number, limit: number) {
  const [box] = await db.select().from(mhLimitedBox).where(eq(mhLimitedBox.limitedBoxId, limitedBoxId)).limit(1)
  if (!box) throw new LimitedAdminError(`${LIMITED_NAME}未找到`) // 对齐旧文案（用 limited 名）

  const p = page > 0 ? page : 1
  const l = limit > 0 ? limit : 20
  const offset = (p - 1) * l

  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_limited_order AS o
    LEFT JOIN mh_goods AS g ON o.goods_id = g.goods_id
    WHERE o.limited_box_id = ${limitedBoxId}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT o.limited_order_id, o.uid, o.create_time, g.name, g.cover_pic, g.goods_type
    FROM mh_limited_order AS o
    LEFT JOIN mh_goods AS g ON o.goods_id = g.goods_id
    WHERE o.limited_box_id = ${limitedBoxId}
    ORDER BY o.limited_order_id DESC
    LIMIT ${l} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => ({
    limited_order_id: num(r.limited_order_id),
    uid: num(r.uid),
    create_time: formatTs(r.create_time),
    name: r.name ?? null,
    cover_pic: fullPic(r.cover_pic, domain),
    goods_type: num(r.goods_type),
  }))

  return { total, page: p, limit: l, list }
}

// 对齐 LimitedController::getLimitedName（type 0~6）
export async function getLimitedNameMap(type: number): Promise<Record<string, string>> {
  const tableMap: Record<number, { table: string, key: string }> = {
    0: { table: 'mh_boundless', key: 'boundless_id' },
    1: { table: 'mh_limited', key: 'limited_id' },
    2: { table: 'mh_stages', key: 'stages_id' },
    3: { table: 'mh_casing', key: 'casing_id' },
    4: { table: 'mh_goldenkey', key: 'goldenkey_id' },
    5: { table: 'mh_king', key: 'king_id' },
    6: { table: 'mh_touch', key: 'touch_id' },
  }
  const conf = tableMap[type] ?? tableMap[0]
  const rows = await db.execute(sql`
    SELECT ${sql.raw(conf.key)} AS id, name
    FROM ${sql.raw(conf.table)}
    WHERE status = ${STATUS_NORMAL}
    ORDER BY weigh DESC
  `)
  const map: Record<string, string> = {}
  for (const r of rows.rows as Array<{ id: number, name: string }>) {
    map[String(r.id)] = r.name
  }
  return map
}

// 供统计用：对齐 LimitedModel::getAllLimitedList
export async function getAllLimitedListBase(input: {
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

  const wheres: SQL[] = [sql`l.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`l.name LIKE ${`%${input.name}%`}`)
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`l.is_release = ${input.isPresale}`)
  }
  if (input.categoryId) wheres.push(sql`l.category_id = ${input.categoryId}`)
  if (input.goodsName) {
    const limitedIds = await getLimitedIdsByGoodsName(input.goodsName)
    if (limitedIds.length === 0) {
      return { total: 0, page, limit, list: [] as Array<{ limited_id: number, name: string }> }
    }
    wheres.push(sql`l.limited_id IN (${sql.join(limitedIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_limited AS l
    LEFT JOIN mh_category AS c ON l.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)
  const listRes = await db.execute(sql`
    SELECT l.limited_id, l.name
    FROM mh_limited AS l
    LEFT JOIN mh_category AS c ON l.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY l.weigh DESC, l.limited_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)
  const list = (listRes.rows as Array<{ limited_id: number, name: string }>).map((r) => ({
    limited_id: num(r.limited_id),
    name: r.name,
  }))
  return { total, page, limit, list }
}
