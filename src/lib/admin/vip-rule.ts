import { and, asc, count, desc, eq, gt, inArray, lt } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhGoods,
  mhVipDailyReward,
  mhVipLevelReward,
  mhVipRule,
} from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const REWARD_TYPE_POINTS = 0
const REWARD_TYPE_GOODS = 1
const REWARD_TYPE_COUPONS = 2
const PLAY_TYPE_MH_VIP = 13 // GoodsModel::GOODS_USE_AREA_VIP

export class VipRuleAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VipRuleAdminError'
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export type PrizeItem = {
  num: number
  reward_type: number
  reward_value: number | string
}

export type VipRuleWriteParams = {
  vip_level: number
  consume_lower: number // 已转分
  diy_max_consume: number // 已转分
  icon: string
  day_points_exchange_num: number
  daily_prize_list: PrizeItem[]
  prize_list: PrizeItem[]
}

async function checkVipGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhVipLevelReward.vipLevelRewardId })
    .from(mhVipLevelReward)
    .where(and(
      eq(mhVipLevelReward.rewardType, REWARD_TYPE_GOODS),
      eq(mhVipLevelReward.rewardValue, goodsId),
      eq(mhVipLevelReward.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_vip_rule = 13）
async function updateVipPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_VIP)
  const addIds = [...new Set((goodsIds.addGoodsIds ?? []).filter((id) => Number.isFinite(id) && id > 0))]
  const delIds = [...new Set((goodsIds.delGoodsIds ?? []).filter((id) => Number.isFinite(id) && id > 0))]

  if (delIds.length) {
    const delRows = await tx
      .select({ goodsId: mhGoods.goodsId, playType: mhGoods.playType })
      .from(mhGoods)
      .where(inArray(mhGoods.goodsId, delIds))
    for (const goodsData of delRows) {
      const goodsPlay = goodsData.playType ?? ''
      if (!goodsPlay) continue
      let arr = goodsPlay.split(',').filter(Boolean)
      if (arr.includes(playKey)) {
        const stillUsed = await checkVipGoodsStillUsed(tx, goodsData.goodsId)
        if (!stillUsed) {
          arr = arr.filter((k) => k !== playKey)
          arr.sort((a, b) => Number(a) - Number(b))
        }
      }
      const nextPlay = arr.join(',')
      await tx
        .update(mhGoods)
        .set({ playType: nextPlay, isUsed: nextPlay ? 1 : 0, updateTime: now })
        .where(eq(mhGoods.goodsId, goodsData.goodsId))
    }
  }

  if (addIds.length) {
    const addRows = await tx
      .select({ goodsId: mhGoods.goodsId, playType: mhGoods.playType })
      .from(mhGoods)
      .where(inArray(mhGoods.goodsId, addIds))
    for (const goodsData of addRows) {
      const goodsPlay = goodsData.playType ?? ''
      const arr = goodsPlay ? goodsPlay.split(',').filter(Boolean) : []
      if (!arr.includes(playKey)) {
        arr.push(playKey)
        arr.sort((a, b) => Number(a) - Number(b))
      }
      await tx
        .update(mhGoods)
        .set({ playType: arr.join(','), isUsed: 1, updateTime: now })
        .where(eq(mhGoods.goodsId, goodsData.goodsId))
    }
  }
}

// 对齐 VipRuleController::checkVipLevelCanAdd
export async function checkVipLevelCanAdd(vipLevel: number, consumeLower: number) {
  const [pre] = await db
    .select({ consumeLower: mhVipRule.consumeLower })
    .from(mhVipRule)
    .where(and(lt(mhVipRule.vipLevel, vipLevel), eq(mhVipRule.status, STATUS_NORMAL)))
    .orderBy(desc(mhVipRule.vipLevel))
    .limit(1)
  if (pre && consumeLower <= pre.consumeLower) {
    throw new VipRuleAdminError('消費下限不能小於上一個等級')
  }

  const [next] = await db
    .select({ consumeLower: mhVipRule.consumeLower })
    .from(mhVipRule)
    .where(and(gt(mhVipRule.vipLevel, vipLevel), eq(mhVipRule.status, STATUS_NORMAL)))
    .orderBy(asc(mhVipRule.vipLevel))
    .limit(1)
  if (next && consumeLower >= next.consumeLower) {
    throw new VipRuleAdminError('消費下限不能大於下一個等級')
  }
}

// 对齐 VipRuleModel::getList
export async function getVipRuleList(page: number, limit: number) {
  const where = eq(mhVipRule.status, STATUS_NORMAL)
  const [countRow] = await db.select({ total: count() }).from(mhVipRule).where(where)
  const rows = await db
    .select({
      vipLevelId: mhVipRule.vipLevelId,
      vipLevel: mhVipRule.vipLevel,
      consumeLower: mhVipRule.consumeLower,
      diyMaxConsume: mhVipRule.diyMaxConsume,
      icon: mhVipRule.icon,
      dayLimitMoney: mhVipRule.dayLimitMoney,
      dayPointsExchangeNum: mhVipRule.dayPointsExchangeNum,
      createTime: mhVipRule.createTime,
    })
    .from(mhVipRule)
    .where(where)
    .orderBy(asc(mhVipRule.vipLevel))
    .offset((page - 1) * limit)
    .limit(limit)

  return {
    total: Number(countRow?.total ?? 0),
    page,
    limit,
    list: rows.map((r) => ({
      vip_level_id: r.vipLevelId,
      vip_level: r.vipLevel,
      consume_lower: r.consumeLower,
      diy_max_consume: r.diyMaxConsume,
      icon: r.icon,
      day_limit_money: r.dayLimitMoney,
      day_points_exchange_num: r.dayPointsExchangeNum,
      create_time: r.createTime ? formatTs(r.createTime) : '',
    })),
  }
}

async function enrichCoupon(rewardValue: number) {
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
    .where(eq(mhCoupon.couponId, rewardValue))
    .limit(1)
  return coupon
}

async function enrichGoods(rewardValue: number) {
  const [goods] = await db
    .select({
      name: mhGoods.name,
      price: mhGoods.price,
      costPrice: mhGoods.costPrice,
      recoveryPrice: mhGoods.recoveryPrice,
      goodsType: mhGoods.goodsType,
    })
    .from(mhGoods)
    .where(eq(mhGoods.goodsId, rewardValue))
    .limit(1)
  return goods
}

// 对齐 VipRuleService::getVipLevelPrizeData
export async function getVipRuleDetail(vipLevel: number) {
  const [row] = await db
    .select({
      vipLevel: mhVipRule.vipLevel,
      consumeLower: mhVipRule.consumeLower,
      diyMaxConsume: mhVipRule.diyMaxConsume,
      icon: mhVipRule.icon,
      dayPointsExchangeNum: mhVipRule.dayPointsExchangeNum,
    })
    .from(mhVipRule)
    .where(and(eq(mhVipRule.vipLevel, vipLevel), eq(mhVipRule.status, STATUS_NORMAL)))
    .limit(1)
  if (!row) return null

  const dailyRows = await db
    .select({
      rewardType: mhVipDailyReward.rewardType,
      rewardValue: mhVipDailyReward.rewardValue,
      num: mhVipDailyReward.num,
    })
    .from(mhVipDailyReward)
    .where(and(eq(mhVipDailyReward.vipLevel, vipLevel), eq(mhVipDailyReward.status, STATUS_NORMAL)))

  const daily_prize_list = []
  for (const item of dailyRows) {
    const base: Record<string, unknown> = {
      reward_type: item.rewardType,
      reward_value: item.rewardValue,
      num: item.num,
    }
    if (item.rewardType === REWARD_TYPE_COUPONS) {
      const coupon = await enrichCoupon(item.rewardValue)
      if (coupon) {
        base.name = coupon.name
        base.attr_type = coupon.attrType
        base.attr_value = coupon.attrValue
        base.min_price = coupon.minPrice
        base.expire_type = coupon.expireType
        base.expire_day = coupon.expireDay
      }
    }
    daily_prize_list.push(base)
  }

  const prizeRows = await db
    .select({
      rewardType: mhVipLevelReward.rewardType,
      rewardValue: mhVipLevelReward.rewardValue,
      num: mhVipLevelReward.num,
    })
    .from(mhVipLevelReward)
    .where(and(eq(mhVipLevelReward.vipLevel, vipLevel), eq(mhVipLevelReward.status, STATUS_NORMAL)))

  const prize_list = []
  for (const item of prizeRows) {
    const base: Record<string, unknown> = {
      reward_type: item.rewardType,
      reward_value: item.rewardValue,
      num: item.num,
      name: '',
      cost_price: 0,
    }
    if (item.rewardType === REWARD_TYPE_GOODS) {
      const goods = await enrichGoods(item.rewardValue)
      if (goods) {
        base.name = goods.name
        base.price = goods.price
        base.cost_price = goods.costPrice
        base.recovery_price = goods.recoveryPrice
        base.goods_type = goods.goodsType
      }
    } else if (item.rewardType === REWARD_TYPE_COUPONS) {
      const coupon = await enrichCoupon(item.rewardValue)
      if (coupon) {
        base.name = coupon.name
        base.attr_type = coupon.attrType
        base.attr_value = coupon.attrValue
        base.min_price = coupon.minPrice
        base.expire_type = coupon.expireType
        base.expire_day = coupon.expireDay
      }
    }
    prize_list.push(base)
  }

  return {
    vip_level: row.vipLevel,
    consume_lower: row.consumeLower,
    diy_max_consume: row.diyMaxConsume,
    icon: row.icon,
    day_points_exchange_num: row.dayPointsExchangeNum,
    daily_prize_list,
    prize_list,
  }
}

async function addDailyPrize(
  tx: Tx,
  dailyPrizeList: PrizeItem[],
  vipLevel: number,
  now: Date,
  isEdit = false,
) {
  if (isEdit) {
    const [exists] = await tx
      .select({ id: mhVipDailyReward.vipDailyRewardId })
      .from(mhVipDailyReward)
      .where(and(eq(mhVipDailyReward.vipLevel, vipLevel), eq(mhVipDailyReward.status, STATUS_NORMAL)))
      .limit(1)
    if (exists) {
      await tx
        .update(mhVipDailyReward)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(and(eq(mhVipDailyReward.vipLevel, vipLevel), eq(mhVipDailyReward.status, STATUS_NORMAL)))
    }
  }

  if (!dailyPrizeList.length) return
  await tx.insert(mhVipDailyReward).values(
    dailyPrizeList.map((value) => ({
      vipLevel,
      rewardType: Number(value.reward_type),
      // 积分类型入库转分
      rewardValue: Number(value.reward_type) === REWARD_TYPE_POINTS
        ? yuanToFen(value.reward_value)
        : Number(value.reward_value),
      num: Number(value.num),
      status: STATUS_NORMAL,
      createTime: now,
    })),
  )
}

async function addLevelPrize(
  tx: Tx,
  vipLevel: number,
  prizeList: PrizeItem[],
  now: Date,
  isEdit = false,
) {
  const addGoodsIds: number[] = []
  const delGoodsIds: number[] = []

  if (isEdit) {
    const old = await tx
      .select({
        rewardType: mhVipLevelReward.rewardType,
        rewardValue: mhVipLevelReward.rewardValue,
      })
      .from(mhVipLevelReward)
      .where(and(eq(mhVipLevelReward.vipLevel, vipLevel), eq(mhVipLevelReward.status, STATUS_NORMAL)))
    if (old.length) {
      await tx
        .update(mhVipLevelReward)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(and(eq(mhVipLevelReward.vipLevel, vipLevel), eq(mhVipLevelReward.status, STATUS_NORMAL)))
      for (const item of old) {
        if (item.rewardType === REWARD_TYPE_GOODS) delGoodsIds.push(item.rewardValue)
      }
    }
  }

  if (prizeList.length) {
    await tx.insert(mhVipLevelReward).values(
      prizeList.map((item) => {
        const rewardType = Number(item.reward_type)
        const rewardValue = rewardType === REWARD_TYPE_POINTS
          ? yuanToFen(item.reward_value)
          : Number(item.reward_value)
        if (rewardType === REWARD_TYPE_GOODS) addGoodsIds.push(rewardValue)
        return {
          vipLevel,
          rewardType,
          rewardValue,
          num: Number(item.num),
          status: STATUS_NORMAL,
          createTime: now,
        }
      }),
    )
  }

  if (addGoodsIds.length || delGoodsIds.length) {
    await updateVipPlayType(tx, { addGoodsIds, delGoodsIds }, now)
  }
}

// 对齐 VipRuleService::add
export async function addVipRule(params: VipRuleWriteParams) {
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx.insert(mhVipRule).values({
        vipLevel: params.vip_level,
        consumeLower: params.consume_lower,
        diyMaxConsume: params.diy_max_consume,
        icon: params.icon,
        dayPointsExchangeNum: params.day_points_exchange_num,
        status: STATUS_NORMAL,
        createTime: now,
      })

      if (params.daily_prize_list.length) {
        await addDailyPrize(tx, params.daily_prize_list, params.vip_level, now)
      }
      if (params.prize_list.length) {
        await addLevelPrize(tx, params.vip_level, params.prize_list, now)
      }
    })
  } catch (e) {
    if (e instanceof VipRuleAdminError) throw e
    console.error('[addVipRule]', e)
    throw new VipRuleAdminError('失败')
  }
}

// 对齐 VipRuleService::edit
export async function editVipRule(params: VipRuleWriteParams) {
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhVipRule)
        .set({
          vipLevel: params.vip_level,
          consumeLower: params.consume_lower,
          diyMaxConsume: params.diy_max_consume,
          icon: params.icon,
          dayPointsExchangeNum: params.day_points_exchange_num,
          status: STATUS_NORMAL,
          updateTime: now,
        })
        .where(and(eq(mhVipRule.vipLevel, params.vip_level), eq(mhVipRule.status, STATUS_NORMAL)))

      // PHP: 空数组不进 addDailyPrize，旧奖品保留
      if (params.daily_prize_list.length) {
        await addDailyPrize(tx, params.daily_prize_list, params.vip_level, now, true)
      }
      if (params.prize_list.length) {
        await addLevelPrize(tx, params.vip_level, params.prize_list, now, true)
      }
    })
  } catch (e) {
    if (e instanceof VipRuleAdminError) throw e
    console.error('[editVipRule]', e)
    throw new VipRuleAdminError('失败')
  }
}

// 对齐 VipRuleController::editVipDayLimit
export async function editVipDayLimit(vipLevel: number, dayLimitMoneyFen: number) {
  const now = getHongKongNow()
  const [row] = await db
    .select({ vipLevelId: mhVipRule.vipLevelId })
    .from(mhVipRule)
    .where(and(eq(mhVipRule.vipLevel, vipLevel), eq(mhVipRule.status, STATUS_NORMAL)))
    .limit(1)
  if (!row) throw new VipRuleAdminError('VIP規則等級未找到')

  await db
    .update(mhVipRule)
    .set({ dayLimitMoney: dayLimitMoneyFen, updateTime: now })
    .where(eq(mhVipRule.vipLevelId, row.vipLevelId))
}

// 对齐 VipRuleService::del
export async function delVipRule(vipLevel: number) {
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .select()
        .from(mhVipRule)
        .where(and(eq(mhVipRule.vipLevel, vipLevel), eq(mhVipRule.status, STATUS_NORMAL)))
        .limit(1)
      if (!model) throw new VipRuleAdminError('VIP規則等級未找到')

      await tx
        .update(mhVipRule)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhVipRule.vipLevelId, model.vipLevelId))

      const [dailyExists] = await tx
        .select({ id: mhVipDailyReward.vipDailyRewardId })
        .from(mhVipDailyReward)
        .where(and(eq(mhVipDailyReward.vipLevel, vipLevel), eq(mhVipDailyReward.status, STATUS_NORMAL)))
        .limit(1)
      if (dailyExists) {
        await tx
          .update(mhVipDailyReward)
          .set({ status: STATUS_DELETE, updateTime: now })
          .where(and(eq(mhVipDailyReward.vipLevel, vipLevel), eq(mhVipDailyReward.status, STATUS_NORMAL)))
      }

      const levelRewards = await tx
        .select({
          rewardType: mhVipLevelReward.rewardType,
          rewardValue: mhVipLevelReward.rewardValue,
        })
        .from(mhVipLevelReward)
        .where(and(eq(mhVipLevelReward.vipLevel, vipLevel), eq(mhVipLevelReward.status, STATUS_NORMAL)))

      const delGoodsIds: number[] = []
      if (levelRewards.length) {
        await tx
          .update(mhVipLevelReward)
          .set({ status: STATUS_DELETE, updateTime: now })
          .where(and(eq(mhVipLevelReward.vipLevel, vipLevel), eq(mhVipLevelReward.status, STATUS_NORMAL)))
        for (const item of levelRewards) {
          if (item.rewardType === REWARD_TYPE_GOODS) delGoodsIds.push(item.rewardValue)
        }
      }

      if (delGoodsIds.length) {
        await updateVipPlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
      }
    })
  } catch (e) {
    if (e instanceof VipRuleAdminError) throw e
    console.error('[delVipRule]', e)
    throw new VipRuleAdminError('失败')
  }
}

export async function findNormalVipRule(vipLevel: number) {
  const [row] = await db
    .select({ vipLevelId: mhVipRule.vipLevelId, vipLevel: mhVipRule.vipLevel })
    .from(mhVipRule)
    .where(and(eq(mhVipRule.vipLevel, vipLevel), eq(mhVipRule.status, STATUS_NORMAL)))
    .limit(1)
  return row ?? null
}
