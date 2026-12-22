import 'server-only'
import { and, asc, count, desc, eq, lte, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhDiy, mhDiyOrder, mhGoods, mhUser, mhVipRule } from '@/db/schema'
import { getUserReceiveBadgePicMap } from '@/lib/client/badge'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { toHongKongTimestamp } from '@/lib/common/hong-kong-time'

export class DiyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DiyError'
  }
}

export const SOURCE_DIY = 4 // PrizeBagModel::SOURCE_DIY / OrderModel::FROM_DIY_ID
const STATUS_NORMAL = 0
const IS_RELEASE_SHOW = 1
const IS_RELEASE_HIDE = 0

function formatHongKongTime(date: Date | string | null | undefined): string {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  return toHongKongTimestamp(d).replace('T', ' ').slice(0, 19) // YYYY-MM-DD HH:mm:ss
}

export type DiyGoodsRow = {
  diy_id: number
  goods_id: number
  name: string
  cover_pic: string
  price: number // 分
  cost_price: number // 分
  recovery_price: number // 分
  goods_type: number
}

// 对齐 DiyModel::getDiyGoodsById；isRelease=0 时不按上架过滤（支付回调可读已下架）
export async function getDiyGoodsById(
  diyId: number,
  status = STATUS_NORMAL,
  isRelease: number = IS_RELEASE_HIDE,
): Promise<DiyGoodsRow | null> {
  const conditions = [eq(mhDiy.diyId, diyId), eq(mhDiy.status, status)]
  if (isRelease) conditions.push(eq(mhDiy.isRelease, isRelease))

  const [row] = await db
    .select({
      diy_id: mhDiy.diyId,
      goods_id: mhDiy.goodsId,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
    })
    .from(mhDiy)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhDiy.goodsId))
    .where(and(...conditions))
    .limit(1)

  if (!row) return null
  return {
    diy_id: Number(row.diy_id),
    goods_id: Number(row.goods_id),
    name: row.name || '',
    cover_pic: row.cover_pic || '',
    price: Number(row.price ?? 0),
    cost_price: Number(row.cost_price ?? 0),
    recovery_price: Number(row.recovery_price ?? 0),
    goods_type: Number(row.goods_type ?? 0),
  }
}

// 对齐 UserModel::getUserDetails 取 diy_max_consume（分）；未登录/无规则返回 0
export async function getUserDiyMaxConsumeFen(uid: number): Promise<number> {
  if (uid < 1) return 0
  const [row] = await db
    .select({ diyMaxConsume: mhVipRule.diyMaxConsume })
    .from(mhUser)
    .leftJoin(mhVipRule, and(
      eq(mhVipRule.vipLevel, mhUser.vipLevel),
      eq(mhVipRule.status, STATUS_NORMAL),
    ))
    .where(eq(mhUser.uid, uid))
    .limit(1)
  return Number(row?.diyMaxConsume ?? 0)
}

// 对齐 DiyController::lists + DiyModel::getClientLists
export async function getDiyClientLists(opts: {
  page: number
  pageSize: number
  sortVal: 'asc' | 'desc'
  name?: string
  uid?: number
}) {
  const page = Math.max(1, opts.page)
  const pageSize = Math.min(50, Math.max(8, opts.pageSize))
  const sortAsc = opts.sortVal === 'asc'

  const conditions = [
    eq(mhDiy.status, STATUS_NORMAL),
    eq(mhDiy.isRelease, IS_RELEASE_SHOW),
  ]
  // 旧 PHP where 把 like 数组当等值，搜索实际失效；此处按意图用 LIKE
  if (opts.name) {
    conditions.push(sql`${mhGoods.name} LIKE ${`%${opts.name}%`}`)
  }

  const where = and(...conditions)
  const [totalRow] = await db
    .select({ c: count() })
    .from(mhDiy)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhDiy.goodsId))
    .where(where)

  const rows = await db
    .select({
      diy_id: mhDiy.diyId,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      is_presale: mhGoods.isPresale,
      create_time: mhDiy.createTime,
    })
    .from(mhDiy)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhDiy.goodsId))
    .where(where)
    .orderBy(
      sortAsc ? asc(mhGoods.price) : desc(mhGoods.price),
      desc(mhDiy.goodsId),
    )
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  const domain = await getSourceDomainName()
  const diyMaxConsumeFen = opts.uid ? await getUserDiyMaxConsumeFen(opts.uid) : 0

  return {
    total: Number(totalRow?.c ?? 0),
    list: rows.map(item => ({
      diy_id: Number(item.diy_id),
      name: item.name || '',
      cover_pic: getFullPath(item.cover_pic || '', domain),
      price: fenToYuan(item.price),
      cost_price: fenToYuan(item.cost_price),
      is_presale: Number(item.is_presale ?? 0),
      create_time: formatHongKongTime(item.create_time),
    })),
    diy_max_consume: diyMaxConsumeFen > 0 ? fenToYuan(diyMaxConsumeFen) : 0,
  }
}

// 对齐 DiyController::orderList + DiyOrderModel::getOrderListByAction
export async function getDiyOrderList(opts: {
  page: number
  pageSize: number
  action: number // 0心仪 1我的
  uid: number
  scale: number
}) {
  const page = Math.max(1, opts.page)
  const pageSize = Math.min(50, Math.max(10, opts.pageSize))
  const conditions = opts.action === 1
    ? [eq(mhDiyOrder.uid, opts.uid)]
    : [eq(mhDiyOrder.isWishGoods, 1)]
  if (opts.scale > 0) conditions.push(lte(mhDiyOrder.diyOrderId, opts.scale))

  const where = and(...conditions)
  const [totalRow] = await db
    .select({ c: count() })
    .from(mhDiyOrder)
    .where(where)

  const rows = await db
    .select({
      diy_order_id: mhDiyOrder.diyOrderId,
      uid: mhDiyOrder.uid,
      nickname: mhDiyOrder.nickname,
      avatar: mhDiyOrder.avatar,
      goods_id: mhDiyOrder.goodsId,
      is_wish_goods: mhDiyOrder.isWishGoods,
      probability: mhDiyOrder.probability,
      create_time: mhDiyOrder.createTime,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      vip_level: mhUser.vipLevel,
    })
    .from(mhDiyOrder)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhDiyOrder.goodsId))
    .leftJoin(mhUser, eq(mhUser.uid, mhDiyOrder.uid))
    .where(where)
    .orderBy(desc(mhDiyOrder.diyOrderId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  const domain = await getSourceDomainName()
  const badgeMap = await getUserReceiveBadgePicMap(rows.map(v => Number(v.uid ?? 0)), domain)

  return {
    total: Number(totalRow?.c ?? 0),
    list: rows.map((item) => {
      const uid = Number(item.uid ?? 0)
      return {
        diy_order_id: Number(item.diy_order_id),
        uid,
        nickname: item.nickname || '',
        avatar: getFullPath(item.avatar || '', domain),
        goods_id: Number(item.goods_id ?? 0),
        is_wish_goods: Number(item.is_wish_goods ?? 0),
        probability: Number(item.probability ?? 0),
        create_time: formatHongKongTime(item.create_time),
        name: item.name || '',
        cover_pic: getFullPath(item.cover_pic || '', domain),
        price: fenToYuan(item.price),
        cost_price: fenToYuan(item.cost_price),
        vip_level: Number(item.vip_level ?? 0),
        badge_pic: badgeMap.get(uid) || '',
      }
    }),
  }
}

// 对齐 DiyController::payOrderDetail — 返回数组（非 {list,first}）
export async function getDiyPayOrderDetail(uid: number, orderId: number) {
  const rows = await db
    .select({
      order_id: mhDiyOrder.orderId,
      goods_id: mhDiyOrder.goodsId,
      is_wish_goods: mhDiyOrder.isWishGoods,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
    })
    .from(mhDiyOrder)
    .innerJoin(mhGoods, eq(mhGoods.goodsId, mhDiyOrder.goodsId))
    .where(and(eq(mhDiyOrder.orderId, orderId), eq(mhDiyOrder.uid, uid)))
    .orderBy(desc(mhGoods.recoveryPrice))

  const domain = await getSourceDomainName()
  return rows.map(item => ({
    order_id: Number(item.order_id),
    goods_id: Number(item.goods_id),
    is_wish_goods: Number(item.is_wish_goods ?? 0),
    name: item.name || '',
    cover_pic: getFullPath(item.cover_pic || '', domain),
    price: fenToYuan(item.price),
    cost_price: fenToYuan(item.cost_price),
    recovery_price: fenToYuan(item.recovery_price),
    goods_type: Number(item.goods_type ?? 0),
  }))
}
