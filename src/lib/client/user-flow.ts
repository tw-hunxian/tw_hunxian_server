import { and, asc, count, desc, eq, gt, lte } from 'drizzle-orm'
import { db } from '@/db'
import { mhMilkSubsidyRecord, mhMilkSubsidyRule, mhUserDayPlayExpenditure } from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { fenToYuan } from '@/lib/client/format'
import { getHongKongDateString, toHongKongTimestamp } from '@/lib/common/hong-kong-time'

const PRICE_MILK_SUBSIDY_TYPE = 4 // 流水补，与 MilkSubsidyModel::PRICE_MILK_SUBSIDY_TYPE 一致
const STATUS_NORMAL = 0
const STATUS_SUBSIDY_WAIT = 0 // 待补

export type UserFlowRuleItem = {
  is_cur_rule: number
  is_finish: number
  milk_subsidy_lower: number
  rate: number
}

export type UserFlowRule = {
  es_price: number
  list: UserFlowRuleItem[]
  total_price: number
  coin_type: string
  next_grade_diff: number
  milk_subsidy_play_type: string
}

function userFlowRuleHandle(
  list: Array<{ milkSubsidyRuleId: number, rate: number, milkSubsidyLower: number }>,
  curRuleId: number | null,
  totalPrice: number,
): UserFlowRuleItem[] {
  return list.map((item) => {
    const isFinish = totalPrice >= item.milkSubsidyLower ? 1 : 0
    const isCurRule = curRuleId != null && item.milkSubsidyRuleId === curRuleId ? 1 : 0
    return {
      is_cur_rule: isCurRule,
      is_finish: isFinish,
      milk_subsidy_lower: fenToYuan(item.milkSubsidyLower),
      rate: Number(item.rate ?? 0),
    }
  })
}

// 1:1 迁移自 UserController::getUserFlowRuleList
export async function getUserFlowRuleList(uid: number): Promise<UserFlowRule> {
  const today = getHongKongDateString() // 对齐旧 date('Y-m-d')（业务东八区）

  const [userFlow] = await db
    .select({
      integral: mhUserDayPlayExpenditure.integral,
      price: mhUserDayPlayExpenditure.price,
      boxCoin: mhUserDayPlayExpenditure.boxCoin,
    })
    .from(mhUserDayPlayExpenditure)
    .where(and(
      eq(mhUserDayPlayExpenditure.uid, uid),
      eq(mhUserDayPlayExpenditure.status, STATUS_SUBSIDY_WAIT),
      eq(mhUserDayPlayExpenditure.date, today),
    ))
    .limit(1)

  // 旧逻辑：price + integral + box_coin；不含 game_coin
  const totalPrice = userFlow
    ? Number(userFlow.price || 0) + Number(userFlow.integral || 0) + Number(userFlow.boxCoin || 0)
    : 0

  const [curRule] = await db
    .select({
      milkSubsidyRuleId: mhMilkSubsidyRule.milkSubsidyRuleId,
      rate: mhMilkSubsidyRule.rate,
    })
    .from(mhMilkSubsidyRule)
    .where(and(
      eq(mhMilkSubsidyRule.type, PRICE_MILK_SUBSIDY_TYPE),
      eq(mhMilkSubsidyRule.status, STATUS_NORMAL),
      lte(mhMilkSubsidyRule.milkSubsidyLower, totalPrice),
    ))
    .orderBy(desc(mhMilkSubsidyRule.milkSubsidyLower))
    .limit(1)

  const [nextGrade] = await db
    .select({ milkSubsidyLower: mhMilkSubsidyRule.milkSubsidyLower })
    .from(mhMilkSubsidyRule)
    .where(and(
      eq(mhMilkSubsidyRule.type, PRICE_MILK_SUBSIDY_TYPE),
      eq(mhMilkSubsidyRule.status, STATUS_NORMAL),
      gt(mhMilkSubsidyRule.milkSubsidyLower, totalPrice),
    ))
    .orderBy(asc(mhMilkSubsidyRule.milkSubsidyLower))
    .limit(1)

  const ruleRows = await db
    .select({
      milkSubsidyRuleId: mhMilkSubsidyRule.milkSubsidyRuleId,
      rate: mhMilkSubsidyRule.rate,
      milkSubsidyLower: mhMilkSubsidyRule.milkSubsidyLower,
    })
    .from(mhMilkSubsidyRule)
    .where(and(
      eq(mhMilkSubsidyRule.type, PRICE_MILK_SUBSIDY_TYPE),
      eq(mhMilkSubsidyRule.status, STATUS_NORMAL),
    ))
    .orderBy(asc(mhMilkSubsidyRule.milkSubsidyLower))

  const rate = Number(curRule?.rate ?? 0)
  // 对齐旧：min(max(100, round(total*rate/10000)*100), totalPrice) 再 fenToYuan；无档或 rate≤0 为 0
  const esPrice = (curRule && rate > 0)
    ? fenToYuan(Math.min(Math.max(100, Math.round(totalPrice * rate / 10000) * 100), totalPrice))
    : 0

  const nextGradePrice = nextGrade?.milkSubsidyLower
  const nextGradeDiff = nextGradePrice != null ? Number(nextGradePrice) - totalPrice : 0 - totalPrice
  const nextGradeDiffYuan = nextGradeDiff >= 0 ? fenToYuan(nextGradeDiff) : 0

  const [coinType, playType] = await Promise.all([
    getConfigValue('milk_subsidy_coin_type', '0'),
    getConfigValue('milk_subsidy_play_type', '-1'),
  ])

  return {
    es_price: esPrice,
    list: userFlowRuleHandle(ruleRows, curRule?.milkSubsidyRuleId ?? null, totalPrice),
    total_price: fenToYuan(totalPrice),
    coin_type: coinType,
    next_grade_diff: nextGradeDiffYuan,
    milk_subsidy_play_type: playType,
  }
}

function formatHongKongTime(date: Date | string | null | undefined): string {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  return toHongKongTimestamp(d).replace('T', ' ').slice(0, 19) // YYYY-MM-DD HH:mm:ss
}

export type UserFlowHistoryItem = {
  integral: number
  coin_type: number
  create_time: string
}

// 1:1 迁移自 MilkSubsidyRecordModel::getClientList + UserController::getUserFlowList
export async function getUserFlowList(
  uid: number,
  page: number,
  pageSize: number,
): Promise<{ total: number, page: number, page_size: number, list: UserFlowHistoryItem[] }> {
  const where = and(
    eq(mhMilkSubsidyRecord.uid, uid),
    eq(mhMilkSubsidyRecord.type, PRICE_MILK_SUBSIDY_TYPE),
    eq(mhMilkSubsidyRecord.status, STATUS_NORMAL),
  )

  const [totalRow] = await db
    .select({ c: count() })
    .from(mhMilkSubsidyRecord)
    .where(where)

  const rows = await db
    .select({
      integral: mhMilkSubsidyRecord.milkSubsidyIntegral,
      coinType: mhMilkSubsidyRecord.coinType,
      createTime: mhMilkSubsidyRecord.createTime,
    })
    .from(mhMilkSubsidyRecord)
    .where(where)
    .orderBy(desc(mhMilkSubsidyRecord.milkSubsidyRecordId))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  return {
    total: Number(totalRow?.c ?? 0),
    page,
    page_size: pageSize,
    list: rows.map(item => ({
      integral: fenToYuan(item.integral),
      coin_type: Number(item.coinType ?? 0),
      create_time: formatHongKongTime(item.createTime),
    })),
  }
}
