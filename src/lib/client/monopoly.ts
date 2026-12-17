import 'server-only'
import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhCoupon,
  mhGoods,
  mhMonopoly,
  mhMonopolyGrid,
  mhMonopolyGridConfig,
} from '@/db/schema'
import { getConfigMap } from '@/lib/client/config'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { dbTimestampGte, dbTimestampLte, getHongKongNow } from '@/lib/common/hong-kong-time'

const TYPE_THREE = 3
const TYPE_FOUR = 4
const TYPE_FIVE = 5 // 商品
const TYPE_SIX = 6 // 优惠券
const TYPE_EIGHT = 8 // 无限赏
const TYPE_NINE = 9
const COUPON_ATTR_TYPE_FULL_SUB = 1

export async function getApiMonopolyDetail(): Promise<{ ok: true, data: Record<string, unknown> } | { ok: false, msg: string }> {
  const [configMap, domain] = await Promise.all([
    getConfigMap(['is_monopoly_switch', 'monopoly_points']),
    getSourceDomainName(),
  ])

  if (Number(configMap.get('is_monopoly_switch') ?? 0) !== 1) {
    return { ok: false, msg: '活動未開啟' }
  }

  const now = getHongKongNow()
  const [monopoly] = await db
    .select({
      monopoly_id: mhMonopoly.monopolyId,
      start_time: mhMonopoly.startTime,
      end_time: mhMonopoly.endTime,
      title: mhMonopoly.title,
      introduce: mhMonopoly.introduce,
    })
    .from(mhMonopoly)
    .where(and(
      eq(mhMonopoly.status, 0),
      eq(mhMonopoly.isRelease, 1),
      dbTimestampLte(mhMonopoly.startTime, now),
      dbTimestampGte(mhMonopoly.endTime, now),
    ))
    .limit(1)

  if (!monopoly) return { ok: false, msg: '活動不存在或未開始' }

  const monopolyData = {
    ...monopoly,
    exchange_points: configMap.get('monopoly_points') ?? 0,
  }

  const grids = await db
    .select({ grid_num: mhMonopolyGrid.gridNum, cover_pic: mhMonopolyGrid.coverPic })
    .from(mhMonopolyGrid)
    .where(eq(mhMonopolyGrid.monopolyId, monopoly.monopoly_id))

  const gridList = await Promise.all(grids.map(async (grid) => {
    const configs = await db
      .select({
        grid_num: mhMonopolyGridConfig.gridNum,
        type: mhMonopolyGridConfig.type,
        value: mhMonopolyGridConfig.value,
        num: mhMonopolyGridConfig.num,
      })
      .from(mhMonopolyGridConfig)
      .where(and(
        eq(mhMonopolyGridConfig.monopolyId, monopoly.monopoly_id),
        eq(mhMonopolyGridConfig.gridNum, grid.grid_num),
        eq(mhMonopolyGridConfig.status, 0),
      ))

    const list = await Promise.all(configs.map(async (v) => {
      if (v.type === TYPE_THREE || v.type === TYPE_FOUR || v.type === TYPE_NINE) {
        return { ...v, value: fenToYuan(v.value) }
      }
      if (v.type === TYPE_FIVE) {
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
          .where(eq(mhGoods.goodsId, v.value))
          .limit(1)
        if (goods) {
          return {
            ...goods,
            grid_num: v.grid_num,
            type: v.type,
            value: v.value,
            num: v.num,
            price: fenToYuan(goods.price),
            cost_price: fenToYuan(goods.cost_price),
            recovery_price: fenToYuan(goods.recovery_price),
            cover_pic: getFullPath(goods.cover_pic, domain),
          }
        }
      }
      if (v.type === TYPE_SIX) {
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
          .where(eq(mhCoupon.couponId, v.value))
          .limit(1)
        if (coupon) {
          return {
            ...coupon,
            grid_num: v.grid_num,
            type: v.type,
            value: Number(coupon.attr_type) === COUPON_ATTR_TYPE_FULL_SUB ? fenToYuan(coupon.attr_value) : v.value,
            min_price: fenToYuan(coupon.min_price),
            num: v.num,
          }
        }
      }
      if (v.type === TYPE_EIGHT) {
        const [boundless] = await db
          .select({
            boundless_id: mhBoundless.boundlessId,
            name: mhBoundless.name,
            price: mhBoundless.price,
            cover_pic: mhBoundless.coverPic,
          })
          .from(mhBoundless)
          .where(eq(mhBoundless.boundlessId, v.value))
          .limit(1)
        if (boundless) {
          return {
            ...boundless,
            grid_num: v.grid_num,
            type: v.type,
            value: v.value,
            num: v.num,
            cover_pic: getFullPath(boundless.cover_pic, domain),
            price: fenToYuan(boundless.price),
          }
        }
      }
      return v
    }))

    return {
      grid_num: grid.grid_num,
      cover_pic: getFullPath(grid.cover_pic, domain),
      type: configs[0]?.type ?? null,
      list,
    }
  }))

  return { ok: true, data: { monopoly: monopolyData, grid_list: gridList } }
}
