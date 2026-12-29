import 'server-only'
import { and, count, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhCoupon,
  mhGoods,
  mhLimited,
  mhStages,
  mhUserWishExhibitionRecords,
  mhUserWishExhibitionSelectGoodsRecords,
  mhWishExhibitionReward,
} from '@/db/schema'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import {
  dbTimestampGte,
  dbTimestampLt,
  getHongKongDateString,
  getHongKongNow,
} from '@/lib/common/hong-kong-time'

const STATUS_NORMAL = 0
const IS_ING = 0
const IS_FINISH = 1
const LIGHT_UP_YES = 0

const PLAY_TYPE_BOUNDLESS = 1
const PLAY_TYPE_LIMITED = 2
const PLAY_TYPE_STAGES = 5

const REWARD_TYPE_GOODS = 1
const REWARD_TYPE_COUPONS = 2
const REWARD_TYPE_INTEGRAL = 3
const REWARD_TYPE_POINTS = 4
const REWARD_TYPE_BOX_COIN = 5

export type WishGoodsItem = {
  level: number
  status: number
  goods_id: number
  name: string
  cover_pic: string
  price: number
  cost_price: number
  recovery_price: number
}

export type WishRewardItem = {
  reward_type: number
  reward_coin_type: number
  reward_value: string | number
  num: number
  name?: string
  cover_pic?: string
  price?: number
  cost_price?: number
  recovery_price?: number
  goods_type?: number
  attr_type?: number
  attr_value?: number | string
  min_price?: number
  expire_type?: number
  expire_day?: number
}

export type WishExhibitionListItem = {
  master_id: number
  source_id: number
  box_name: string
  box_cover_pic: string
  select_goods_total: number
  light_up_num: number
  goods_list: WishGoodsItem[]
  reward_list: WishRewardItem[]
}

export type WishExhibitionListResult = {
  page: number
  page_size: number
  total: number
  list: WishExhibitionListItem[]
}

// 对齐 WishExhibitionRewardModel::getRewardList + WishExhibitionService::rewardHandle
async function rewardHandle(wishExhibitionId: number, domain: string): Promise<WishRewardItem[]> {
  const rewardList = await db
    .select({
      rewardType: mhWishExhibitionReward.rewardType,
      rewardCoinType: mhWishExhibitionReward.rewardCoinType,
      rewardValue: mhWishExhibitionReward.rewardValue,
      num: mhWishExhibitionReward.num,
    })
    .from(mhWishExhibitionReward)
    .where(
      and(
        eq(mhWishExhibitionReward.wishExhibitionId, wishExhibitionId),
        eq(mhWishExhibitionReward.status, STATUS_NORMAL),
      ),
    )

  const result: WishRewardItem[] = []
  for (const val of rewardList) {
    const item: WishRewardItem = {
      reward_type: val.rewardType,
      reward_coin_type: val.rewardCoinType,
      reward_value: val.rewardValue,
      num: val.num,
    }
    if (
      val.rewardType === REWARD_TYPE_INTEGRAL
      || val.rewardType === REWARD_TYPE_POINTS
      || val.rewardType === REWARD_TYPE_BOX_COIN
    ) {
      item.reward_value = fenToYuan(Number(val.rewardValue))
    }
    else if (val.rewardType === REWARD_TYPE_GOODS) {
      const [goods] = await db
        .select({
          name: mhGoods.name,
          coverPic: mhGoods.coverPic,
          price: mhGoods.price,
          costPrice: mhGoods.costPrice,
          recoveryPrice: mhGoods.recoveryPrice,
          goodsType: mhGoods.goodsType,
        })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, Number(val.rewardValue)))
        .limit(1)
      if (goods) {
        item.name = goods.name
        item.cover_pic = getFullPath(goods.coverPic, domain)
        item.price = fenToYuan(goods.price)
        item.cost_price = fenToYuan(goods.costPrice)
        item.recovery_price = fenToYuan(goods.recoveryPrice)
        item.goods_type = goods.goodsType
      }
    }
    else if (val.rewardType === REWARD_TYPE_COUPONS) {
      const [coupon] = await db
        .select({
          name: mhCoupon.name,
          attrType: mhCoupon.attrType,
          attrValue: mhCoupon.attrValue,
          minPrice: mhCoupon.minPrice,
          expireType: mhCoupon.expireType,
          expireDay: mhCoupon.expireDay,
        })
        .from(mhCoupon)
        .where(eq(mhCoupon.couponId, Number(val.rewardValue)))
        .limit(1)
      if (coupon) {
        item.name = coupon.name
        item.attr_type = coupon.attrType
        item.attr_value = coupon.attrType === 1 ? fenToYuan(coupon.attrValue) : coupon.attrValue
        item.min_price = fenToYuan(coupon.minPrice)
        item.expire_type = coupon.expireType
        item.expire_day = coupon.expireDay
      }
    }
    result.push(item)
  }
  return result
}

// 对齐 UserWishExhibitionSelectGoodsRecordsModel::getLightUpNum
async function getLightUpNum(userWishExhibitionRecordsId: number, isAll = 0): Promise<number> {
  if (!isAll) {
    const [row] = await db
      .select({ total: count() })
      .from(mhUserWishExhibitionSelectGoodsRecords)
      .where(
        and(
          eq(mhUserWishExhibitionSelectGoodsRecords.userWishExhibitionRecordsId, userWishExhibitionRecordsId),
          eq(mhUserWishExhibitionSelectGoodsRecords.status, LIGHT_UP_YES),
        ),
      )
    return Number(row?.total ?? 0)
  }
  const [row] = await db
    .select({ total: count() })
    .from(mhUserWishExhibitionSelectGoodsRecords)
    .where(eq(mhUserWishExhibitionSelectGoodsRecords.userWishExhibitionRecordsId, userWishExhibitionRecordsId))
  return Number(row?.total ?? 0)
}

// 对齐 UserWishExhibitionRecordsModel::getClientList + WishExhibitionService::listsHandle
export async function getWishExhibitionList(params: {
  uid: number
  status: number
  page: number
  pageSize: number
  sourceId?: number
  masterId?: number
}): Promise<WishExhibitionListResult> {
  const { uid, status, page, pageSize } = params
  const sourceId = params.sourceId ?? 0
  const masterId = params.masterId ?? 0
  const domain = await getSourceDomainName()
  const todayStart = `${getHongKongDateString(getHongKongNow())}T00:00:00+08:00`

  const conditions = [eq(mhUserWishExhibitionRecords.uid, uid)]
  if (sourceId && masterId) {
    conditions.push(eq(mhUserWishExhibitionRecords.masterId, masterId))
    conditions.push(eq(mhUserWishExhibitionRecords.playType, sourceId))
  }

  // status 入参：0进行中 1已完成 2未完成（库内 status 仍为 0/1）
  if (status === IS_ING) {
    conditions.push(eq(mhUserWishExhibitionRecords.status, IS_ING))
    conditions.push(dbTimestampGte(mhUserWishExhibitionRecords.createTime, todayStart))
  }
  else if (status === IS_FINISH) {
    conditions.push(eq(mhUserWishExhibitionRecords.status, IS_FINISH))
  }
  else {
    conditions.push(eq(mhUserWishExhibitionRecords.status, IS_ING))
    conditions.push(dbTimestampLt(mhUserWishExhibitionRecords.createTime, todayStart))
  }

  const whereClause = and(...conditions)

  const [totalRow] = await db
    .select({ total: count() })
    .from(mhUserWishExhibitionRecords)
    .where(whereClause)
  const total = Number(totalRow?.total ?? 0)

  // 按 play_type 拼盒子名/封面（对齐 getClientList COALESCE 三表 left join）
  const rows = await db
    .select({
      userWishExhibitionRecordsId: mhUserWishExhibitionRecords.userWishExhibitionRecordsId,
      wishExhibitionId: mhUserWishExhibitionRecords.wishExhibitionId,
      masterId: mhUserWishExhibitionRecords.masterId,
      sourceId: mhUserWishExhibitionRecords.playType,
      boxName: sql<string>`COALESCE(${mhBoundless.name}, ${mhLimited.name}, ${mhStages.name}, '')`,
      boxCoverPic: sql<string>`COALESCE(${mhBoundless.coverPic}, ${mhLimited.coverPic}, ${mhStages.coverPic}, '')`,
    })
    .from(mhUserWishExhibitionRecords)
    .leftJoin(
      mhBoundless,
      and(
        eq(mhBoundless.boundlessId, mhUserWishExhibitionRecords.masterId),
        eq(mhUserWishExhibitionRecords.playType, PLAY_TYPE_BOUNDLESS),
      ),
    )
    .leftJoin(
      mhLimited,
      and(
        eq(mhLimited.limitedId, mhUserWishExhibitionRecords.masterId),
        eq(mhUserWishExhibitionRecords.playType, PLAY_TYPE_LIMITED),
      ),
    )
    .leftJoin(
      mhStages,
      and(
        eq(mhStages.stagesId, mhUserWishExhibitionRecords.masterId),
        eq(mhUserWishExhibitionRecords.playType, PLAY_TYPE_STAGES),
      ),
    )
    .where(whereClause)
    .orderBy(desc(mhUserWishExhibitionRecords.userWishExhibitionRecordsId))
    .offset(pageSize * (page - 1))
    .limit(pageSize)

  const list: WishExhibitionListItem[] = []
  for (const row of rows) {
    const goodsRows = await db
      .select({
        level: mhUserWishExhibitionSelectGoodsRecords.level,
        status: mhUserWishExhibitionSelectGoodsRecords.status,
        goodsId: mhGoods.goodsId,
        name: mhGoods.name,
        coverPic: mhGoods.coverPic,
        price: mhGoods.price,
        costPrice: mhGoods.costPrice,
        recoveryPrice: mhGoods.recoveryPrice,
      })
      .from(mhUserWishExhibitionSelectGoodsRecords)
      .leftJoin(mhGoods, eq(mhGoods.goodsId, mhUserWishExhibitionSelectGoodsRecords.goodsId))
      .where(
        eq(
          mhUserWishExhibitionSelectGoodsRecords.userWishExhibitionRecordsId,
          row.userWishExhibitionRecordsId,
        ),
      )

    const goodsList: WishGoodsItem[] = goodsRows.map(g => ({
      level: g.level,
      status: g.status,
      goods_id: Number(g.goodsId ?? 0),
      name: g.name ?? '',
      cover_pic: getFullPath(g.coverPic ?? '', domain),
      price: fenToYuan(g.price),
      cost_price: fenToYuan(g.costPrice),
      recovery_price: fenToYuan(g.recoveryPrice),
    }))

    const selectGoodsTotal = await getLightUpNum(row.userWishExhibitionRecordsId, 1)
    const lightUpNum = await getLightUpNum(row.userWishExhibitionRecordsId)
    const rewardList = await rewardHandle(row.wishExhibitionId, domain)

    list.push({
      master_id: row.masterId,
      source_id: row.sourceId,
      box_name: row.boxName || '',
      box_cover_pic: getFullPath(row.boxCoverPic || '', domain),
      select_goods_total: selectGoodsTotal,
      light_up_num: lightUpNum,
      goods_list: goodsList,
      reward_list: rewardList,
    })
  }

  return { page, page_size: pageSize, total, list }
}
