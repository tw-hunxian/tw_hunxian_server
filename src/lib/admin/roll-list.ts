import { eq, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import { mhCoupon, mhGoods, mhRollPrize } from '@/db/schema'
import {
  ATTR_TYPE_COUPON,
  ATTR_TYPE_GOODS,
  RollAdminError,
  STATUS_NORMAL,
  formatTs,
  num,
} from '@/lib/admin/roll-shared'

export { RollAdminError }

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

// 对齐 RollService::listHandle
export async function listHandle(list: {
  total: number
  page: number
  limit: number
  list: Array<Record<string, unknown>>
}) {
  for (const value of list.list) {
    let goodsNum = 0
    let goodsPrice = 0
    let couponNum = 0
    let couponPrice = 0
    const rollId = num(value.roll_id)
    const prizes = await db
      .select({
        attrType: mhRollPrize.attrType,
        attrValue: mhRollPrize.attrValue,
        num: mhRollPrize.num,
      })
      .from(mhRollPrize)
      .where(eq(mhRollPrize.rollId, rollId))

    for (const v of prizes) {
      if (v.attrType === ATTR_TYPE_GOODS) {
        const [goods] = await db
          .select({ costPrice: mhGoods.costPrice })
          .from(mhGoods)
          .where(eq(mhGoods.goodsId, v.attrValue))
          .limit(1)
        goodsNum += v.num
        goodsPrice += v.num * Number(goods?.costPrice ?? 0)
      } else if (v.attrType === ATTR_TYPE_COUPON) {
        const [coupon] = await db
          .select({ attrType: mhCoupon.attrType, attrValue: mhCoupon.attrValue })
          .from(mhCoupon)
          .where(eq(mhCoupon.couponId, v.attrValue))
          .limit(1)
        couponNum += v.num
        // attr_type=1 满减：累加 attr_value（分）
        couponPrice += coupon?.attrType === 1 ? v.num * Number(coupon.attrValue ?? 0) : 0
      }
    }

    value.goods_num = goodsNum
    value.goods_price = goodsPrice
    value.coupon_num = couponNum
    value.coupon_price = couponPrice
  }
  return list
}

// 对齐 RollModel::getRollList + RollService::listHandle
export async function getRollList(input: {
  page: number
  limit: number
  title: string
  isOpen: number | ''
  isRelease: number | ''
  status: number | ''
  type: number
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 10
  const offset = (page - 1) * limit

  // 默认 status=正常；若再传 status 会追加条件（对齐 PHP 双 where 行为）
  const wheres: SQL[] = [sql`status = ${STATUS_NORMAL}`]
  if (input.title) wheres.push(sql`title LIKE ${`%${input.title}%`}`)
  if (input.isOpen === 0 || input.isOpen === 1) {
    wheres.push(sql`is_open = ${input.isOpen}`)
  }
  if (input.isRelease === 0 || input.isRelease === 1) {
    wheres.push(sql`is_release = ${input.isRelease}`)
  }
  if (input.status === 0 || input.status === 1) {
    wheres.push(sql`status = ${input.status}`)
  }
  if (input.type === 1) {
    wheres.push(sql`is_official = ${1}`)
  } else if (input.type === 2) {
    wheres.push(sql`is_official = ${0}`)
  }

  const whereSql = andWhere(wheres)
  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_roll AS mr
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      roll_id, uid, title, cover_pic, inside_pic, start_time, end_time,
      attr_type, attr_value, introduce, is_official, is_open, is_release,
      is_home, is_reject, "explain"
    FROM mh_roll AS mr
    WHERE ${whereSql}
    ORDER BY weigh DESC, roll_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const list = (listRes.rows as Array<Record<string, unknown>>).map((r) => ({
    roll_id: num(r.roll_id),
    uid: num(r.uid),
    title: r.title ?? '',
    cover_pic: r.cover_pic ?? '',
    inside_pic: r.inside_pic ?? '',
    start_time: formatTs(r.start_time),
    end_time: formatTs(r.end_time),
    attr_type: num(r.attr_type),
    attr_value: r.attr_value ?? '',
    introduce: r.introduce ?? '',
    is_official: num(r.is_official),
    is_open: num(r.is_open),
    is_release: num(r.is_release),
    is_home: num(r.is_home),
    is_reject: num(r.is_reject),
    explain: r.explain ?? '',
  }))

  return listHandle({ total, page, limit, list })
}

// 对齐 RollService::detailHandle
export async function detailHandle(
  rows: Array<{
    roll_prize_id: number
    roll_id: number
    attr_type: number
    attr_value: number
    prize_level: number
    num: number
    weigh: number
    create_time: string
    update_time: string | null
  }>,
) {
  const out: Array<Record<string, unknown>> = []
  for (const v of rows) {
    let prizeList: Record<string, unknown> | null = null
    if (v.attr_type === ATTR_TYPE_GOODS) {
      const [goods] = await db
        .select({
          name: mhGoods.name,
          cover_pic: mhGoods.coverPic,
          price: mhGoods.price,
          cost_price: mhGoods.costPrice,
          goods_type: mhGoods.goodsType,
        })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, v.attr_value))
        .limit(1)
      prizeList = goods
        ? {
            name: goods.name,
            cover_pic: goods.cover_pic,
            price: num(goods.price),
            cost_price: num(goods.cost_price),
            goods_type: num(goods.goods_type),
          }
        : null
    } else if (v.attr_type === ATTR_TYPE_COUPON) {
      const [coupon] = await db
        .select({
          name: mhCoupon.name,
          attr_type: mhCoupon.attrType,
          attr_value: mhCoupon.attrValue,
          min_price: mhCoupon.minPrice,
          expire_type: mhCoupon.expireType,
          expire_day: mhCoupon.expireDay,
        })
        .from(mhCoupon)
        .where(eq(mhCoupon.couponId, v.attr_value))
        .limit(1)
      prizeList = coupon
        ? {
            name: coupon.name,
            attr_type: num(coupon.attr_type),
            attr_value: num(coupon.attr_value),
            min_price: num(coupon.min_price),
            expire_type: num(coupon.expire_type),
            expire_day: num(coupon.expire_day),
          }
        : null
    }
    out.push({ ...v, prize_list: prizeList })
  }
  return out
}

// 对齐 RollController::getRollDetail
export async function getRollDetail(rollId: number) {
  const rows = await db
    .select()
    .from(mhRollPrize)
    .where(eq(mhRollPrize.rollId, rollId))

  const mapped = rows.map((r) => ({
    roll_prize_id: r.rollPrizeId,
    roll_id: r.rollId,
    attr_type: r.attrType,
    attr_value: r.attrValue,
    prize_level: r.prizeLevel,
    num: r.num,
    weigh: r.weigh,
    create_time: formatTs(r.createTime),
    update_time: r.updateTime ? formatTs(r.updateTime) : null,
  }))
  return detailHandle(mapped)
}

// 对齐 RollModel::getUserJoinRoll
export async function getUserJoinRoll(input: {
  page: number
  limit: number
  rollId: number
  userCode: string
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 10
  const offset = (page - 1) * limit

  const wheres: SQL[] = [sql`mjr.roll_id = ${input.rollId}`]
  if (input.userCode) wheres.push(sql`mu.code = ${input.userCode}`)
  const whereSql = andWhere(wheres)

  const countRes = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_join_roll AS mjr
    LEFT JOIN mh_user AS mu ON mjr.uid = mu.uid
    WHERE ${whereSql}
  `)
  const total = num((countRes.rows[0] as { total?: unknown })?.total)

  const listRes = await db.execute(sql`
    SELECT
      mjr.*,
      mu.nickname,
      mu.code AS user_code,
      mu.phone
    FROM mh_join_roll AS mjr
    LEFT JOIN mh_user AS mu ON mjr.uid = mu.uid
    WHERE ${whereSql}
    ORDER BY mjr.is_winning DESC, mjr.join_roll_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const list: Array<Record<string, unknown>> = []
  for (const raw of listRes.rows as Array<Record<string, unknown>>) {
    const row: Record<string, unknown> = {
      join_roll_id: num(raw.join_roll_id),
      uid: num(raw.uid),
      roll_id: num(raw.roll_id),
      code: raw.code ?? '',
      is_winning: num(raw.is_winning),
      winning_data: raw.winning_data ?? '',
      winning_time: formatTs(raw.winning_time),
      create_time: formatTs(raw.create_time),
      update_time: formatTs(raw.update_time),
      nickname: raw.nickname ?? null,
      user_code: raw.user_code ?? null,
      phone: raw.phone ?? null,
    }

    if (num(raw.is_winning) === 1) {
      const winningDataIds: string[] = []
      const prizeList: Array<Record<string, unknown>> = []
      let winningData: Array<Record<string, unknown>> = []
      try {
        winningData = raw.winning_data ? JSON.parse(String(raw.winning_data)) as Array<Record<string, unknown>> : []
      } catch {
        winningData = []
      }
      if (!Array.isArray(winningData)) winningData = []

      for (const item of winningData) {
        if (item.roll_prize_id == null) continue
        const rollPrizeId = num(item.roll_prize_id)
        const [rollPrize] = await db
          .select()
          .from(mhRollPrize)
          .where(eq(mhRollPrize.rollPrizeId, rollPrizeId))
          .limit(1)
        if (!rollPrize) continue

        const attrType = rollPrize.attrType
        const attrValue = rollPrize.attrValue
        const searchKey = `${attrValue}@${attrType}`
        const index = winningDataIds.indexOf(searchKey)

        if (attrType === ATTR_TYPE_GOODS) {
          if (index === -1) {
            const [g] = await db
              .select({
                goods_id: mhGoods.goodsId,
                name: mhGoods.name,
                cover_pic: mhGoods.coverPic,
                price: mhGoods.price,
              })
              .from(mhGoods)
              .where(eq(mhGoods.goodsId, attrValue))
              .limit(1)
            prizeList.push({
              goods_id: g?.goods_id ?? attrValue,
              name: g?.name ?? '',
              attr_type: 1,
              num: 1,
              cover_pic: g?.cover_pic ?? '',
              price: num(g?.price),
            })
            winningDataIds.push(searchKey)
          } else {
            prizeList[index].num = num(prizeList[index].num) + 1
          }
        } else if (attrType === ATTR_TYPE_COUPON) {
          if (index === -1) {
            const [c] = await db
              .select({
                coupon_id: mhCoupon.couponId,
                name: mhCoupon.name,
                attr_type: mhCoupon.attrType,
                attr_value: mhCoupon.attrValue,
                min_price: mhCoupon.minPrice,
                expire_type: mhCoupon.expireType,
                expire_day: mhCoupon.expireDay,
              })
              .from(mhCoupon)
              .where(eq(mhCoupon.couponId, attrValue))
              .limit(1)
            prizeList.push({
              coupon_id: c?.coupon_id ?? attrValue,
              name: c?.name ?? '',
              attr_type: 2,
              num: 1,
              coupon_type: num(c?.attr_type),
              attr_value: num(c?.attr_value),
              min_price: num(c?.min_price),
              expire_type: num(c?.expire_type),
              expire_day: num(c?.expire_day),
            })
            winningDataIds.push(searchKey)
          } else {
            prizeList[index].num = num(prizeList[index].num) + 1
          }
        }
      }
      row.prize_list = prizeList
    } else {
      row.prize_list = ''
    }
    list.push(row)
  }

  return { total, page, limit, list }
}
