import { eq, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhBoutique, mhStages } from '@/db/schema'
import {
  formatTs,
  num,
  StagesAdminError,
  STATUS_NORMAL,
} from '@/lib/admin/stages-shared'
import { getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'

export { StagesAdminError }

function fullPic(path: unknown, domain: string): string {
  const raw = path != null ? String(path) : ''
  return raw ? getFullPath(raw, domain) : ''
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

async function getStagesIdsByGoodsName(goodsName: string): Promise<number[]> {
  const like = `%${goodsName}%`
  const rows = await db.execute(sql`
    SELECT sbp.stages_id
    FROM mh_stages_barrier_prize AS sbp
    LEFT JOIN mh_goods AS g ON sbp.goods_id = g.goods_id
    WHERE sbp.status = ${STATUS_NORMAL}
      AND g.status = ${STATUS_NORMAL}
      AND g.name LIKE ${like}
  `)
  return [...new Set((rows.rows as Array<{ stages_id: number }>).map((r) => num(r.stages_id)))]
}

async function getMaxBarrierNumByStagesId(stagesId: number): Promise<number> {
  const res = await db.execute(sql`
    SELECT barrier_num
    FROM mh_stages_barrier
    WHERE stages_id = ${stagesId} AND status = ${STATUS_NORMAL}
    ORDER BY barrier_num DESC
    LIMIT 1
  `)
  const row = res.rows[0] as { barrier_num?: unknown } | undefined
  return row ? num(row.barrier_num) : 0
}

// 对齐 StagesModel::getList + StagesService::listHandle
export async function getStagesList(input: {
  page: number
  limit: number
  name: string
  isPresale: number // PHP 默认 -1；>=0 时按 is_release 筛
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

  const wheres: SQL[] = [sql`s.status = ${STATUS_NORMAL}`]
  // PHP: if ($isResale >= 0) where is_release
  if (input.isPresale >= 0) wheres.push(sql`s.is_release = ${input.isPresale}`)
  if (input.startTime) wheres.push(sql`s.create_time >= ${input.startTime}::timestamptz`)
  if (input.endTime) wheres.push(sql`s.create_time <= ${input.endTime}::timestamptz`)
  if (input.name) wheres.push(sql`s.name LIKE ${`%${input.name}%`}`)
  if (input.categoryId) wheres.push(sql`s.category_id = ${input.categoryId}`)
  if (input.minPrice >= 0) wheres.push(sql`s.price >= ${yuanToFen(input.minPrice)}`)
  if (input.maxPrice >= 0) wheres.push(sql`s.price <= ${yuanToFen(input.maxPrice)}`)

  if (input.goodsName) {
    const stagesIds = await getStagesIdsByGoodsName(input.goodsName)
    if (stagesIds.length === 0) {
      return { total: 0, page, limit, list: [] as Record<string, unknown>[] }
    }
    wheres.push(sql`s.stages_id IN (${sql.join(stagesIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const sortSql =
    input.sortField === 'price' && (input.sortValue === 'asc' || input.sortValue === 'desc')
      ? input.sortValue === 'asc'
        ? sql`s.price ASC,`
        : sql`s.price DESC,`
      : sql``

  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_stages AS s
    LEFT JOIN mh_category AS c ON s.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      s.stages_id, s.category_id, s.name, s.cover_pic, s.price, s.vip_level,
      s.new_user, s.hot_value, s.single_cost, s.profit, s.profit_rate,
      s.tag_text, s.tag_color, s.tag_bg_color, s.channel, s.recommend, s.weigh,
      s.is_release, s.status, s.create_time,
      c.name AS category_name
    FROM mh_stages AS s
    LEFT JOIN mh_category AS c ON s.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY ${sortSql} s.weigh DESC, s.stages_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const list = await Promise.all(
    (listRes.rows as Array<Record<string, unknown>>).map(async (r) => {
      const stagesId = num(r.stages_id)
      const maxBarrierNum = await getMaxBarrierNumByStagesId(stagesId)
      return {
        ...r,
        stages_id: stagesId,
        category_id: num(r.category_id),
        cover_pic: fullPic(r.cover_pic, domain),
        price: num(r.price),
        vip_level: num(r.vip_level),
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
        max_barrier_num: maxBarrierNum,
      }
    }),
  )

  return { total, page, limit, list }
}

async function getStagesLevelDescMap(): Promise<Record<number, string>> {
  const rows = await db
    .select({ levelKey: mhBoutique.levelKey, levelName: mhBoutique.levelName })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, 'stages'))
  const map: Record<number, string> = {}
  for (const r of rows) map[Number(r.levelKey)] = r.levelName
  return map
}

// 对齐 StagesController::detail + StagesService::detailHandle
export async function getStagesDetail(stagesId: number): Promise<Record<string, unknown>> {
  const [model] = await db.select().from(mhStages).where(eq(mhStages.stagesId, stagesId)).limit(1)
  if (!model) throw new StagesAdminError('闯关未找到')

  const domain = await getSourceDomainName()
  const levelKey = await getStagesLevelDescMap()

  const barrierRes = await db.execute(sql`
    SELECT stages_barrier_id, barrier_num
    FROM mh_stages_barrier
    WHERE stages_id = ${stagesId} AND status = ${STATUS_NORMAL}
    ORDER BY barrier_num
  `)

  const barrierList = await Promise.all(
    (barrierRes.rows as Array<{ stages_barrier_id: number, barrier_num: number }>).map(async (barrier) => {
      const barrierId = num(barrier.stages_barrier_id)
      const ticketRes = await db.execute(sql`
        SELECT COALESCE(SUM(ticket), 0) AS ticket
        FROM mh_stages_barrier_tickets
        WHERE stages_id = ${stagesId} AND stages_barrier_id = ${barrierId}
      `)
      const ticket = num((ticketRes.rows[0] as { ticket?: unknown })?.ticket)

      // PHP detail 不按 g.status 过滤
      const goodsRes = await db.execute(sql`
        SELECT
          p.stages_barrier_prize_id, p.goods_id, p.level, p.probability, p.is_pass,
          g.name, g.cover_pic, g.status, g.price, g.cost_price, g.recovery_price
        FROM mh_stages_barrier_prize AS p
        LEFT JOIN mh_goods AS g ON p.goods_id = g.goods_id
        WHERE p.stages_barrier_id = ${barrierId} AND p.status = ${STATUS_NORMAL}
      `)

      const goodsList = (goodsRes.rows as Array<Record<string, unknown>>).map((goods) => ({
        stages_barrier_prize_id: num(goods.stages_barrier_prize_id),
        goods_id: num(goods.goods_id),
        level: num(goods.level),
        probability: num(goods.probability),
        is_pass: num(goods.is_pass),
        name: goods.name ?? null,
        cover_pic: fullPic(goods.cover_pic, domain),
        status: num(goods.status),
        price: num(goods.price),
        cost_price: num(goods.cost_price),
        recovery_price: num(goods.recovery_price),
        level_desc: levelKey[num(goods.level)] ?? '未知',
      }))

      return {
        stages_barrier_id: barrierId,
        barrier_num: num(barrier.barrier_num),
        ticket,
        goods_list: goodsList,
      }
    }),
  )

  return {
    stages_id: model.stagesId,
    category_id: model.categoryId,
    name: model.name,
    cover_pic: fullPic(model.coverPic, domain),
    price: model.price,
    vip_level: model.vipLevel,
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
    barrier_list: barrierList,
  }
}

// 对齐 StagesModel::getWinningRecord + Controller level_desc / unset level
export async function getWinningRecord(input: {
  stagesId: number
  page: number
  limit: number
  level: number
  goodsName: string
  code: string
  barrierNum: number
  userIdentity: number | null
  startTime: string
  endTime: string
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const wheres: SQL[] = [sql`so.stages_id = ${input.stagesId}`]
  if (input.level) wheres.push(sql`sbp.level = ${input.level}`)
  if (input.code) wheres.push(sql`u.code = ${input.code}`)
  if (input.goodsName) wheres.push(sql`g.name LIKE ${`%${input.goodsName}%`}`)
  if (input.barrierNum > 0) wheres.push(sql`sb.barrier_num = ${input.barrierNum}`)
  // PHP：默认 '' 且 `'' >= 0` 为真，会 where user_identity=''（MySQL 整型常当 0）
  if (input.userIdentity === null || input.userIdentity >= 0) {
    wheres.push(sql`u.user_identity = ${input.userIdentity ?? 0}`)
  }
  if (input.startTime) wheres.push(sql`so.create_time >= ${input.startTime}::timestamptz`)
  if (input.endTime) wheres.push(sql`so.create_time <= ${input.endTime}::timestamptz`)

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_stages_order AS so
    LEFT JOIN mh_user AS u ON so.uid = u.uid
    LEFT JOIN mh_stages_barrier AS sb ON so.stages_barrier_id = sb.stages_barrier_id
    LEFT JOIN mh_stages_barrier_prize AS sbp ON so.stages_barrier_prize_id = sbp.stages_barrier_prize_id
    LEFT JOIN mh_goods AS g ON so.goods_id = g.goods_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      so.stages_order_id, so.create_time,
      u.uid, u.nickname, u.code,
      g.goods_id, g.price, g.name AS goods_name, g.cover_pic, g.goods_type,
      sb.barrier_num, sbp.level
    FROM mh_stages_order AS so
    LEFT JOIN mh_user AS u ON so.uid = u.uid
    LEFT JOIN mh_stages_barrier AS sb ON so.stages_barrier_id = sb.stages_barrier_id
    LEFT JOIN mh_stages_barrier_prize AS sbp ON so.stages_barrier_prize_id = sbp.stages_barrier_prize_id
    LEFT JOIN mh_goods AS g ON so.goods_id = g.goods_id
    WHERE ${whereSql}
    ORDER BY so.stages_order_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const domain = await getSourceDomainName()
  const levelKey = await getStagesLevelDescMap()
  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => {
    const level = num(r.level)
    return {
      stages_order_id: num(r.stages_order_id),
      create_time: formatTs(r.create_time),
      uid: num(r.uid),
      nickname: r.nickname ?? null,
      code: r.code ?? null,
      goods_id: num(r.goods_id),
      price: num(r.price),
      goods_name: r.goods_name ?? null,
      cover_pic: fullPic(r.cover_pic, domain),
      goods_type: num(r.goods_type),
      barrier_num: num(r.barrier_num),
      // PHP unset level，只留 level_desc
      level_desc: levelKey[level] ?? '未知',
    }
  })

  return { total, page, limit, list }
}

// 对齐 StagesModel::getAllStagesList
export async function getAllStagesListBase(input: {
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

  const wheres: SQL[] = [sql`s.status = ${STATUS_NORMAL}`]
  if (input.name) wheres.push(sql`s.name LIKE ${`%${input.name}%`}`)
  if (input.isPresale !== null && [0, 1].includes(input.isPresale)) {
    wheres.push(sql`s.is_release = ${input.isPresale}`)
  }
  if (input.categoryId) wheres.push(sql`s.category_id = ${input.categoryId}`)
  if (input.minPrice >= 0) wheres.push(sql`s.price >= ${yuanToFen(input.minPrice)}`)
  if (input.maxPrice >= 0) wheres.push(sql`s.price <= ${yuanToFen(input.maxPrice)}`)
  if (input.goodsName) {
    const stagesIds = await getStagesIdsByGoodsName(input.goodsName)
    if (stagesIds.length === 0) {
      return { total: 0, page, limit, list: [] as Array<{ stages_id: number, name: string }> }
    }
    wheres.push(sql`s.stages_id IN (${sql.join(stagesIds.map((id) => sql`${id}`), sql`, `)})`)
  }

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_stages AS s
    LEFT JOIN mh_category AS c ON s.category_id = c.category_id
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)
  const listRes = await db.execute(sql`
    SELECT s.stages_id, s.name
    FROM mh_stages AS s
    LEFT JOIN mh_category AS c ON s.category_id = c.category_id
    WHERE ${whereSql}
    ORDER BY s.weigh DESC, s.stages_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)
  const list = (listRes.rows as Array<{ stages_id: number, name: string }>).map((r) => ({
    stages_id: num(r.stages_id),
    name: r.name,
  }))
  return { total, page, limit, list }
}
