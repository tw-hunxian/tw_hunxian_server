import { eq, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhBoutique, mhCasing } from '@/db/schema'
import {
  ATTR_TYPE_GOODS,
  CasingAdminError,
  formatTs,
  num,
  STATUS_NORMAL,
} from '@/lib/admin/casing-shared'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'

export { CasingAdminError }

function fullPic(path: unknown, domain: string): string {
  const raw = path != null ? String(path) : ''
  return raw ? getFullPath(raw, domain) : ''
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

async function getCasingIdsByGoodsName(goodsName: string): Promise<number[]> {
  const like = `%${goodsName}%`
  const boxRes = await db.execute(sql`
    SELECT cbp.casing_id
    FROM mh_casing_box_prize AS cbp
    LEFT JOIN mh_goods AS g ON cbp.goods_id = g.goods_id
    WHERE cbp.status = ${STATUS_NORMAL}
      AND g.status = ${STATUS_NORMAL}
      AND g.name LIKE ${like}
  `)
  const prizeRes = await db.execute(sql`
    SELECT cp.casing_id
    FROM mh_casing_prize AS cp
    LEFT JOIN mh_goods AS g ON cp.attr_value = g.goods_id
    WHERE cp.status = ${STATUS_NORMAL}
      AND g.status = ${STATUS_NORMAL}
      AND cp.attr_type = ${ATTR_TYPE_GOODS}
      AND g.name LIKE ${like}
  `)
  const ids = [
    ...(boxRes.rows as Array<{ casing_id: number }>).map((r) => num(r.casing_id)),
    ...(prizeRes.rows as Array<{ casing_id: number }>).map((r) => num(r.casing_id)),
  ]
  return [...new Set(ids)]
}

// 对齐 CasingModel::getList
export async function getCasingList(input: {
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

  const wheres: SQL[] = [sql`ca.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`ca.name LIKE ${`%${input.name}%`}`)
  // PHP: !is_null($isPresale) && in_array($isPresale, [0, 1])
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`ca.is_release = ${input.isPresale}`)
  }
  if (input.startTime) wheres.push(sql`ca.create_time >= ${input.startTime}::timestamptz`)
  if (input.endTime) wheres.push(sql`ca.create_time <= ${input.endTime}::timestamptz`)
  if (input.categoryId) wheres.push(sql`ca.category_id = ${input.categoryId}`)

  if (input.goodsName) {
    const casingIds = await getCasingIdsByGoodsName(input.goodsName)
    if (casingIds.length === 0) {
      return { total: 0, page, limit, list: [] as Record<string, unknown>[] }
    }
    wheres.push(sql`ca.casing_id IN (${sql.join(casingIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const sortSql =
    input.sortField === 'price' && (input.sortValue === 'asc' || input.sortValue === 'desc')
      ? input.sortValue === 'asc'
        ? sql`ca.price ASC,`
        : sql`ca.price DESC,`
      : sql``

  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_casing AS ca
    LEFT JOIN mh_category AS c ON ca.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      ca.casing_id, ca.category_id, ca.name, ca.cover_pic, ca.big_pic, ca.price, ca.vip_level,
      ca.discounts_rate, ca.new_user, ca.hot_value, ca.single_cost, ca.profit, ca.profit_rate,
      ca.tag_text, ca.tag_color, ca.tag_bg_color, ca.channel, ca.recommend, ca.weigh,
      ca.is_release, ca.status, ca.create_time,
      c.name AS category_name
    FROM mh_casing AS ca
    LEFT JOIN mh_category AS c ON ca.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY ${sortSql} ca.weigh DESC, ca.casing_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => ({
    ...r,
    casing_id: num(r.casing_id),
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

async function getCasingLevelDescMap(): Promise<Record<number, string>> {
  const rows = await db
    .select({ levelKey: mhBoutique.levelKey, levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, 'casing'))
  const map: Record<number, string> = {}
  for (const r of rows) map[Number(r.levelKey)] = r.levelName
  return map
}

// 对齐 CasingService::getPrizeListHandle
async function getPrizeListHandle(casingId: number, domain: string) {
  const prizeRes = await db.execute(sql`
    SELECT casing_prize_id, attr_type, attr_value, level, probability
    FROM mh_casing_prize
    WHERE casing_id = ${casingId} AND status = ${STATUS_NORMAL}
    ORDER BY casing_prize_id DESC
  `)

  const prizeList: Record<string, unknown>[] = []
  for (const value of prizeRes.rows as Array<Record<string, unknown>>) {
    const attrType = num(value.attr_type)
    if (attrType === ATTR_TYPE_GOODS) {
      const goodsId = num(value.attr_value)
      const goodsRes = await db.execute(sql`
        SELECT name, cover_pic, price, cost_price, recovery_price
        FROM mh_goods
        WHERE goods_id = ${goodsId}
        LIMIT 1
      `)
      const goods = (goodsRes.rows[0] ?? {}) as Record<string, unknown>
      prizeList.push({
        attr_type: attrType,
        goods_id: goodsId,
        level: num(value.level),
        probability: num(value.probability), // 库内 int，前端 /1000
        name: goods.name ?? null,
        cover_pic: fullPic(goods.cover_pic, domain),
        price: num(goods.price),
        cost_price: num(goods.cost_price),
        recovery_price: num(goods.recovery_price),
      })
    } else {
      const boxId = num(value.attr_value)
      const boxRes = await db.execute(sql`
        SELECT name, cover_pic
        FROM mh_casing_box
        WHERE casing_box_id = ${boxId} AND status = ${STATUS_NORMAL}
        LIMIT 1
      `)
      const box = (boxRes.rows[0] ?? {}) as Record<string, unknown>
      const goodsRes = await db.execute(sql`
        SELECT
          p.goods_id, p.level, p.probability,
          g.name, g.cover_pic, g.price, g.cost_price, g.recovery_price
        FROM mh_casing_box_prize AS p
        LEFT JOIN mh_goods AS g ON g.goods_id = p.goods_id
        WHERE p.casing_box_id = ${boxId} AND p.status = ${STATUS_NORMAL}
      `)
      prizeList.push({
        attr_type: attrType,
        name: (box.name as string | undefined) ?? '未知',
        cover_pic: fullPic(box.cover_pic, domain),
        level: num(value.level),
        probability: num(value.probability),
        goods_list: (goodsRes.rows as Array<Record<string, unknown>>).map((g) => ({
          goods_id: num(g.goods_id),
          level: num(g.level),
          probability: num(g.probability),
          name: g.name ?? null,
          cover_pic: fullPic(g.cover_pic, domain),
          price: num(g.price),
          cost_price: num(g.cost_price),
          recovery_price: num(g.recovery_price),
        })),
      })
    }
  }
  return prizeList
}

// 对齐 CasingController::detail
export async function getCasingDetail(casingId: number): Promise<Record<string, unknown>> {
  const [model] = await db.select().from(mhCasing).where(eq(mhCasing.casingId, casingId)).limit(1)
  if (!model) throw new CasingAdminError('数据不存在')

  const domain = await getSourceDomainName()
  const prizeList = await getPrizeListHandle(casingId, domain)

  return {
    casing_id: model.casingId,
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
    // 对齐 PHP $hidden = ['update_time']
    prize_list: prizeList,
  }
}

// 对齐 CasingOrderModel::getWinningRecord + Controller level_desc
export async function getWinningRecord(input: {
  casingId: number
  page: number
  limit: number
  uid: number
  nickname: string
  level: number
  boxLevel: number
  goodsName: string
  code: string
  userIdentity: number | null
  startTime: string
  endTime: string
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const wheres: SQL[] = [sql`co.casing_id = ${input.casingId}`]
  if (input.uid) wheres.push(sql`u.uid = ${input.uid}`)
  if (input.code) wheres.push(sql`u.code = ${input.code}`)
  if (input.nickname) wheres.push(sql`u.nickname LIKE ${`%${input.nickname}%`}`)
  if (input.level) wheres.push(sql`p.level = ${input.level}`)
  if (input.goodsName) wheres.push(sql`g.name LIKE ${`%${input.goodsName}%`}`)
  // PHP：默认 '' 且 `'' >= 0` 为真，会 where user_identity=''（MySQL 整型常当 0）
  if (input.userIdentity === null || input.userIdentity >= 0) {
    wheres.push(sql`u.user_identity = ${input.userIdentity ?? 0}`)
  }
  if (input.boxLevel) wheres.push(sql`bp.level = ${input.boxLevel}`)
  if (input.startTime) wheres.push(sql`co.create_time >= ${input.startTime}::timestamptz`)
  if (input.endTime) wheres.push(sql`co.create_time <= ${input.endTime}::timestamptz`)

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_casing_order AS co
    LEFT JOIN mh_user AS u ON co.uid = u.uid
    LEFT JOIN mh_casing_prize AS p ON co.casing_prize_id = p.casing_prize_id
    LEFT JOIN mh_casing_box_prize AS bp ON co.casing_box_prize_id = bp.casing_box_prize_id
    LEFT JOIN mh_goods AS g ON co.goods_id = g.goods_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      co.casing_order_id, co.create_time,
      u.uid, u.nickname, u.avatar, u.code,
      g.goods_id, g.price, g.name AS goods_name, g.cover_pic, g.goods_type,
      p.level, bp.level AS box_level
    FROM mh_casing_order AS co
    LEFT JOIN mh_user AS u ON co.uid = u.uid
    LEFT JOIN mh_casing_prize AS p ON co.casing_prize_id = p.casing_prize_id
    LEFT JOIN mh_casing_box_prize AS bp ON co.casing_box_prize_id = bp.casing_box_prize_id
    LEFT JOIN mh_goods AS g ON co.goods_id = g.goods_id
    WHERE ${whereSql}
    ORDER BY co.casing_order_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const levelKey = await getCasingLevelDescMap()
  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => {
    const level = num(r.level)
    const boxLevelRaw = r.box_level
    const hasBoxLevel = boxLevelRaw != null && boxLevelRaw !== '' && num(boxLevelRaw) >= 0
    return {
      casing_order_id: num(r.casing_order_id),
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
      level,
      level_desc: level >= 0 ? (levelKey[level] ?? '未知') : '未知',
      box_level: hasBoxLevel ? num(boxLevelRaw) : '',
      box_level_desc: hasBoxLevel ? (levelKey[num(boxLevelRaw)] ?? '') : '',
    }
  })

  return { total, page, limit, list }
}

// 对齐 CasingModel::getAllCasingList
export async function getAllCasingListBase(input: {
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

  const wheres: SQL[] = [sql`ca.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`ca.name LIKE ${`%${input.name}%`}`)
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`ca.is_release = ${input.isPresale}`)
  }
  if (input.categoryId) wheres.push(sql`ca.category_id = ${input.categoryId}`)
  if (input.goodsName) {
    const casingIds = await getCasingIdsByGoodsName(input.goodsName)
    if (casingIds.length === 0) {
      return { total: 0, page, limit, list: [] as Array<{ casing_id: number, name: string }> }
    }
    wheres.push(sql`ca.casing_id IN (${sql.join(casingIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_casing AS ca
    LEFT JOIN mh_category AS c ON ca.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)
  const listRes = await db.execute(sql`
    SELECT ca.casing_id, ca.name
    FROM mh_casing AS ca
    LEFT JOIN mh_category AS c ON ca.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY ca.weigh DESC, ca.casing_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)
  const list = (listRes.rows as Array<{ casing_id: number, name: string }>).map((r) => ({
    casing_id: num(r.casing_id),
    name: r.name,
  }))
  return { total, page, limit, list }
}
