import { and, asc, count, desc, eq, gt, inArray, lt, ne, or } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhCasing,
  mhGoldenkey,
  mhGoods,
  mhKing,
  mhLimited,
  mhMilkSubsidyReward,
  mhMilkSubsidyRule,
  mhStages,
  mhTouch,
} from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

export class MilkSubsidyRuleAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MilkSubsidyRuleAdminError'
  }
}

const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const REWARD_TYPE_PERCENTAGE = 1
const REWARD_TYPE_GOODS = 2
const REWARD_TYPE_LOTTERY_NUM = 3
const PLAY_TYPE_MH_MILK = 20 // GoodsModel::GOODS_USE_AREA_MILK_SUBSIDY

const PLAY_TYPE_BOUNDLESS = 1
const PLAY_TYPE_LIMITED = 2
const PLAY_TYPE_BARRIER = 5
const PLAY_TYPE_CASING = 6
const PLAY_TYPE_GOLDENKEY = 7
const PLAY_TYPE_KING = 8
const PLAY_TYPE_TOUCH = 9

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export type RewardItem = {
  play_type: number
  reward_value: number | string
  num: number
}

function num(v: unknown): number {
  return Number(v ?? 0)
}

async function checkMilkGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhMilkSubsidyReward.milkSubsidyRewardId })
    .from(mhMilkSubsidyReward)
    .innerJoin(mhMilkSubsidyRule, eq(mhMilkSubsidyRule.milkSubsidyRuleId, mhMilkSubsidyReward.milkSubsidyRuleId))
    .where(and(
      eq(mhMilkSubsidyRule.rewardType, REWARD_TYPE_GOODS),
      eq(mhMilkSubsidyReward.rewardValue, String(goodsId)),
      eq(mhMilkSubsidyReward.status, STATUS_NORMAL),
      eq(mhMilkSubsidyRule.status, STATUS_NORMAL),
      inArray(mhMilkSubsidyRule.type, [1, 2]), // 日补/周补
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_milk_subsidy_rule = 20）
async function updateMilkPlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_MILK)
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
        const stillUsed = await checkMilkGoodsStillUsed(tx, goodsData.goodsId)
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

async function getBoxData(masterId: number, playType: number) {
  switch (playType) {
    case PLAY_TYPE_BOUNDLESS: {
      const [r] = await db.select({ name: mhBoundless.name, cover_pic: mhBoundless.coverPic }).from(mhBoundless).where(eq(mhBoundless.boundlessId, masterId)).limit(1)
      return r ?? null
    }
    case PLAY_TYPE_LIMITED: {
      const [r] = await db.select({ name: mhLimited.name, cover_pic: mhLimited.coverPic }).from(mhLimited).where(eq(mhLimited.limitedId, masterId)).limit(1)
      return r ?? null
    }
    case PLAY_TYPE_BARRIER: {
      const [r] = await db.select({ name: mhStages.name, cover_pic: mhStages.coverPic }).from(mhStages).where(eq(mhStages.stagesId, masterId)).limit(1)
      return r ?? null
    }
    case PLAY_TYPE_CASING: {
      const [r] = await db.select({ name: mhCasing.name, cover_pic: mhCasing.coverPic }).from(mhCasing).where(eq(mhCasing.casingId, masterId)).limit(1)
      return r ?? null
    }
    case PLAY_TYPE_GOLDENKEY: {
      const [r] = await db.select({ name: mhGoldenkey.name, cover_pic: mhGoldenkey.coverPic }).from(mhGoldenkey).where(eq(mhGoldenkey.goldenkeyId, masterId)).limit(1)
      return r ?? null
    }
    case PLAY_TYPE_KING: {
      const [r] = await db.select({ name: mhKing.name, cover_pic: mhKing.coverPic }).from(mhKing).where(eq(mhKing.kingId, masterId)).limit(1)
      return r ?? null
    }
    case PLAY_TYPE_TOUCH: {
      const [r] = await db.select({ name: mhTouch.name, cover_pic: mhTouch.coverPic }).from(mhTouch).where(eq(mhTouch.touchId, masterId)).limit(1)
      return r ?? null
    }
    default:
      return null
  }
}

// 对齐 MilkSubsidyService::listHandle
async function listHandle(
  list: Array<{
    milk_subsidy_rule_id: number
    rate: number
    milk_subsidy_lower: number
    reward_type: number
    create_time: string | null
    reward_list: Array<Record<string, unknown>>
  }>,
) {
  for (const val of list) {
    for (const reward of val.reward_list) {
      if (val.reward_type === REWARD_TYPE_GOODS) {
        const goodsId = num(reward.reward_value)
        const [goods] = await db
          .select({
            name: mhGoods.name,
            cover_pic: mhGoods.coverPic,
            price: mhGoods.price,
            cost_price: mhGoods.costPrice,
            recovery_price: mhGoods.recoveryPrice,
            goods_type: mhGoods.goodsType,
          })
          .from(mhGoods)
          .where(eq(mhGoods.goodsId, goodsId))
          .limit(1)
        if (goods) Object.assign(reward, goods)
      } else if (val.reward_type === REWARD_TYPE_LOTTERY_NUM) {
        const box = await getBoxData(num(reward.reward_value), num(reward.play_type))
        if (box) {
          reward.name = box.name
          reward.cover_pic = box.cover_pic
        }
      }
    }
  }
  return list
}

// 对齐 MilkSubsidyModel::getList + MilkSubsidyService::listHandle
export async function getRuleList(page: number, limit: number, type: number) {
  const p = page > 0 ? page : 1
  const l = limit > 0 ? limit : 10
  const offset = (p - 1) * l

  const where = and(eq(mhMilkSubsidyRule.status, STATUS_NORMAL), eq(mhMilkSubsidyRule.type, type))
  const [totalRow] = await db.select({ total: count() }).from(mhMilkSubsidyRule).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      milkSubsidyRuleId: mhMilkSubsidyRule.milkSubsidyRuleId,
      rate: mhMilkSubsidyRule.rate,
      milkSubsidyLower: mhMilkSubsidyRule.milkSubsidyLower,
      rewardType: mhMilkSubsidyRule.rewardType,
      createTime: mhMilkSubsidyRule.createTime,
    })
    .from(mhMilkSubsidyRule)
    .where(where)
    .orderBy(desc(mhMilkSubsidyRule.milkSubsidyLower))
    .limit(l)
    .offset(offset)

  const list = []
  for (const r of rows) {
    const rewards = await db
      .select({
        reward_value: mhMilkSubsidyReward.rewardValue,
        play_type: mhMilkSubsidyReward.playType,
        num: mhMilkSubsidyReward.num,
      })
      .from(mhMilkSubsidyReward)
      .where(and(
        eq(mhMilkSubsidyReward.milkSubsidyRuleId, r.milkSubsidyRuleId),
        eq(mhMilkSubsidyReward.status, STATUS_NORMAL),
      ))

    list.push({
      milk_subsidy_rule_id: r.milkSubsidyRuleId,
      rate: num(r.rate),
      milk_subsidy_lower: r.milkSubsidyLower,
      reward_type: r.rewardType,
      create_time: r.createTime ? formatTs(r.createTime) : null,
      reward_list: rewards.map((rw) => ({
        reward_value: rw.reward_value,
        play_type: rw.play_type,
        num: rw.num,
      })),
    })
  }

  return { total, page: p, limit: l, list: await listHandle(list) }
}

async function softDeleteRewards(tx: Tx, ruleId: number, now: Date) {
  const existing = await tx
    .select({ id: mhMilkSubsidyReward.milkSubsidyRewardId })
    .from(mhMilkSubsidyReward)
    .where(and(
      eq(mhMilkSubsidyReward.milkSubsidyRuleId, ruleId),
      eq(mhMilkSubsidyReward.status, STATUS_NORMAL),
    ))
  // 对齐 PHP：update 影响行数为 0 则失败
  if (!existing.length) throw new MilkSubsidyRuleAdminError('失败')
  await tx
    .update(mhMilkSubsidyReward)
    .set({ status: STATUS_DELETE, updateTime: now })
    .where(and(
      eq(mhMilkSubsidyReward.milkSubsidyRuleId, ruleId),
      eq(mhMilkSubsidyReward.status, STATUS_NORMAL),
    ))
}

// 对齐 MilkSubsidyController::setRule 校验 + MilkSubsidyService::setRule
export async function setRule(input: {
  milk_subsidy_rule_id: number
  rate: number
  milk_subsidy_lower_yuan: number
  type: number
  reward_type: number
  reward_list: RewardItem[]
}) {
  const milkSubsidyRuleId = input.milk_subsidy_rule_id || 0
  const rate = num(input.rate)
  const milkSubsidyLower = Math.trunc(yuanToFen(input.milk_subsidy_lower_yuan))
  const type = input.type
  const rewardType = input.reward_type
  const rewardList = input.reward_list ?? []

  if (!rate && !rewardList.length) {
    throw new MilkSubsidyRuleAdminError('奖品不能为空')
  }

  // 百分比门槛×比例至少约 1 元（fen*rate < 10000）
  if (rewardType === REWARD_TYPE_PERCENTAGE && milkSubsidyLower * rate < 10000) {
    throw new MilkSubsidyRuleAdminError('奶补金额不能小于1元')
  }

  const baseWhere = and(eq(mhMilkSubsidyRule.type, type), eq(mhMilkSubsidyRule.status, STATUS_NORMAL))
  const excludeId = milkSubsidyRuleId
    ? ne(mhMilkSubsidyRule.milkSubsidyRuleId, milkSubsidyRuleId)
    : ne(mhMilkSubsidyRule.milkSubsidyRuleId, 0)

  const dupCond = rate
    ? or(eq(mhMilkSubsidyRule.rate, rate), eq(mhMilkSubsidyRule.milkSubsidyLower, milkSubsidyLower))
    : eq(mhMilkSubsidyRule.milkSubsidyLower, milkSubsidyLower)

  const [dup] = await db
    .select({ id: mhMilkSubsidyRule.milkSubsidyRuleId })
    .from(mhMilkSubsidyRule)
    .where(and(baseWhere, excludeId, dupCond))
    .limit(1)
  if (dup) throw new MilkSubsidyRuleAdminError('规则已存在')

  if (rate) {
    const [preRule] = await db
      .select({ rate: mhMilkSubsidyRule.rate })
      .from(mhMilkSubsidyRule)
      .where(and(
        lt(mhMilkSubsidyRule.milkSubsidyLower, milkSubsidyLower),
        baseWhere,
        eq(mhMilkSubsidyRule.rewardType, rewardType),
        excludeId,
      ))
      .orderBy(desc(mhMilkSubsidyRule.milkSubsidyLower))
      .limit(1)
    if (preRule && rate <= num(preRule.rate)) {
      throw new MilkSubsidyRuleAdminError('奶补比例不能小于上一级')
    }

    const [nextRule] = await db
      .select({ rate: mhMilkSubsidyRule.rate })
      .from(mhMilkSubsidyRule)
      .where(and(
        gt(mhMilkSubsidyRule.milkSubsidyLower, milkSubsidyLower),
        baseWhere,
        eq(mhMilkSubsidyRule.rewardType, rewardType),
        excludeId,
      ))
      .orderBy(asc(mhMilkSubsidyRule.milkSubsidyLower))
      .limit(1)
    if (nextRule && rate >= num(nextRule.rate)) {
      throw new MilkSubsidyRuleAdminError('奶补比例不能超过下一级')
    }
  }

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      let ruleId = milkSubsidyRuleId
      let oldRewardType = 0
      const isEdit = milkSubsidyRuleId > 0

      if (isEdit) {
        const [model] = await tx
          .select()
          .from(mhMilkSubsidyRule)
          .where(eq(mhMilkSubsidyRule.milkSubsidyRuleId, milkSubsidyRuleId))
          .limit(1)
        if (!model) throw new MilkSubsidyRuleAdminError('失败')
        oldRewardType = model.rewardType
        await tx
          .update(mhMilkSubsidyRule)
          .set({
            rate,
            milkSubsidyLower,
            type,
            rewardType,
            updateTime: now,
          })
          .where(eq(mhMilkSubsidyRule.milkSubsidyRuleId, milkSubsidyRuleId))
      } else {
        const [inserted] = await tx
          .insert(mhMilkSubsidyRule)
          .values({
            rate,
            milkSubsidyLower,
            type,
            rewardType,
            status: STATUS_NORMAL,
            createTime: now,
          })
          .returning({ id: mhMilkSubsidyRule.milkSubsidyRuleId })
        ruleId = inserted.id
      }

      const delGoodsIds: number[] = []
      const addGoodsIds: number[] = []

      if (isEdit) {
        if (oldRewardType === REWARD_TYPE_GOODS) {
          const oldRewards = await tx
            .select({ rewardValue: mhMilkSubsidyReward.rewardValue })
            .from(mhMilkSubsidyReward)
            .where(and(
              eq(mhMilkSubsidyReward.milkSubsidyRuleId, ruleId),
              eq(mhMilkSubsidyReward.status, STATUS_NORMAL),
            ))
          for (const rw of oldRewards) delGoodsIds.push(num(rw.rewardValue))
        }
        if (oldRewardType !== REWARD_TYPE_PERCENTAGE) {
          await softDeleteRewards(tx, ruleId, now)
        }
      }

      if (rewardList.length) {
        await tx.insert(mhMilkSubsidyReward).values(
          rewardList.map((reward) => ({
            milkSubsidyRuleId: ruleId,
            rewardValue: String(reward.reward_value),
            playType: num(reward.play_type),
            num: reward.num ?? 1,
            status: STATUS_NORMAL,
            createTime: now,
          })),
        )
        if (rewardType === REWARD_TYPE_GOODS) {
          for (const reward of rewardList) addGoodsIds.push(num(reward.reward_value))
        }
      }

      await updateMilkPlayType(tx, { addGoodsIds, delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof MilkSubsidyRuleAdminError) throw e
    console.error('[milk-subsidy-rule/setRule]', e)
    throw new MilkSubsidyRuleAdminError('失败')
  }
}

// 对齐 MilkSubsidyService::delRule
export async function delRule(milkSubsidyRuleId: number) {
  const [rule] = await db
    .select()
    .from(mhMilkSubsidyRule)
    .where(and(
      eq(mhMilkSubsidyRule.milkSubsidyRuleId, milkSubsidyRuleId),
      eq(mhMilkSubsidyRule.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!rule) throw new MilkSubsidyRuleAdminError('奶补规则未找到')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const delGoodsIds: number[] = []
      if (rule.rewardType === REWARD_TYPE_GOODS) {
        const rewards = await tx
          .select({ rewardValue: mhMilkSubsidyReward.rewardValue })
          .from(mhMilkSubsidyReward)
          .where(and(
            eq(mhMilkSubsidyReward.milkSubsidyRuleId, milkSubsidyRuleId),
            eq(mhMilkSubsidyReward.status, STATUS_NORMAL),
          ))
        for (const rw of rewards) delGoodsIds.push(num(rw.rewardValue))
      }

      if (rule.rewardType !== REWARD_TYPE_PERCENTAGE) {
        await softDeleteRewards(tx, milkSubsidyRuleId, now)
      }

      await tx
        .update(mhMilkSubsidyRule)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhMilkSubsidyRule.milkSubsidyRuleId, milkSubsidyRuleId))

      await updateMilkPlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof MilkSubsidyRuleAdminError) throw e
    console.error('[milk-subsidy-rule/delRule]', e)
    throw new MilkSubsidyRuleAdminError('失败')
  }
}
