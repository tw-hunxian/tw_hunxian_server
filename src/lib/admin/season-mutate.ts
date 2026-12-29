import { and, eq, ne, or, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhSeason, mhSeasonReward } from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import {
  getHongKongNow,
  parseHongKongDatetimeLocal,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

const STATUS_NORMAL = 0
const STATUS_DELETE = 1

export class SeasonAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SeasonAdminError'
  }
}

export type SeasonRewardInput = {
  min_price: number | string
  integral?: number | string
  box_coin?: number | string
  coupon_data?: Array<{ coupon_id: number, num: number }>
}

export type SeasonWriteInput = {
  title: string
  start_time: string
  end_time: string
  reward_list: SeasonRewardInput[]
  season_id?: number
}

// 对齐 SeasonController 三路 orWhere 时间重叠
async function findOverlapSeason(startTime: Date, endTime: Date, excludeSeasonId?: number) {
  const startTs = toHongKongTimestamp(startTime)
  const endTs = toHongKongTimestamp(endTime)
  const overlap = or(
    and(
      sql`${mhSeason.startTime} <= ${startTs}::timestamptz`,
      sql`${mhSeason.endTime} >= ${endTs}::timestamptz`,
    ),
    and(
      sql`${mhSeason.startTime} >= ${startTs}::timestamptz`,
      sql`${mhSeason.startTime} < ${endTs}::timestamptz`,
    ),
    and(
      sql`${mhSeason.endTime} > ${startTs}::timestamptz`,
      sql`${mhSeason.endTime} <= ${endTs}::timestamptz`,
    ),
  )!

  const whereParts = [eq(mhSeason.status, STATUS_NORMAL), overlap]
  if (excludeSeasonId != null) whereParts.push(ne(mhSeason.seasonId, excludeSeasonId))

  const [row] = await db
    .select({ seasonId: mhSeason.seasonId })
    .from(mhSeason)
    .where(and(...whereParts))
    .limit(1)
  return row ?? null
}

function assertUniqueMinPrice(rewardList: SeasonRewardInput[]) {
  const oldCount = rewardList.length
  const keys = new Set(rewardList.map((r) => String(r.min_price)))
  if (oldCount > keys.size) {
    throw new SeasonAdminError('不能存在消费金相同的档位')
  }
}

function parseWriteTimes(input: SeasonWriteInput) {
  const startTime = parseHongKongDatetimeLocal(input.start_time)
  const endTime = parseHongKongDatetimeLocal(input.end_time)
  if (!startTime || !endTime) throw new SeasonAdminError('参数有误')
  return { startTime, endTime }
}

// 对齐 SeasonService::addHandle
export async function addSeason(input: SeasonWriteInput): Promise<void> {
  const { startTime, endTime } = parseWriteTimes(input)
  if (await findOverlapSeason(startTime, endTime)) {
    throw new SeasonAdminError('赛季时间范围重叠')
  }
  assertUniqueMinPrice(input.reward_list)

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [season] = await tx
        .insert(mhSeason)
        .values({
          title: input.title,
          startTime,
          endTime,
          createTime: now,
        })
        .returning({ seasonId: mhSeason.seasonId })
      if (!season) throw new SeasonAdminError('失败')

      const rewardRows = input.reward_list.map((value) => ({
        seasonId: season.seasonId,
        minPrice: yuanToFen(value.min_price),
        integral: yuanToFen(value.integral ?? 0),
        boxCoin: yuanToFen(value.box_coin ?? 0),
        couponData: value.coupon_data && value.coupon_data.length > 0 ? JSON.stringify(value.coupon_data) : '',
        createTime: now,
      }))
      if (rewardRows.length > 0) await tx.insert(mhSeasonReward).values(rewardRows)
    })
  } catch (e) {
    if (e instanceof SeasonAdminError) throw e
    console.error('[addSeason]', e)
    throw new SeasonAdminError('失败')
  }
}

// 对齐 SeasonService::editHandle
export async function editSeason(input: SeasonWriteInput & { season_id: number }): Promise<void> {
  const [seasonModel] = await db
    .select()
    .from(mhSeason)
    .where(eq(mhSeason.seasonId, input.season_id))
    .limit(1)
  if (!seasonModel) throw new SeasonAdminError('赛季未找到')
  if (seasonModel.status === STATUS_DELETE) throw new SeasonAdminError('赛季已被删除')

  const nowDate = formatTs(getHongKongNow())
  const startStr = seasonModel.startTime ? formatTs(seasonModel.startTime) : ''
  const endStr = seasonModel.endTime ? formatTs(seasonModel.endTime) : ''
  // 进行中不可改（对齐 PHP start<=now && end>=now）
  if (startStr <= nowDate && endStr >= nowDate) {
    throw new SeasonAdminError('当前赛季正在进行中，不能修改')
  }

  const { startTime, endTime } = parseWriteTimes(input)
  if (await findOverlapSeason(startTime, endTime, seasonModel.seasonId)) {
    throw new SeasonAdminError('赛季时间范围重叠')
  }
  assertUniqueMinPrice(input.reward_list)

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(mhSeasonReward)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhSeasonReward.seasonId, seasonModel.seasonId))

      const [saved] = await tx
        .update(mhSeason)
        .set({
          title: input.title,
          startTime,
          endTime,
          updateTime: now,
        })
        .where(eq(mhSeason.seasonId, seasonModel.seasonId))
        .returning({ seasonId: mhSeason.seasonId })
      if (!saved) throw new SeasonAdminError('失败')

      const rewardRows = input.reward_list.map((value) => ({
        seasonId: seasonModel.seasonId,
        minPrice: yuanToFen(value.min_price),
        integral: yuanToFen(value.integral ?? 0),
        boxCoin: yuanToFen(value.box_coin ?? 0),
        couponData: value.coupon_data && value.coupon_data.length > 0 ? JSON.stringify(value.coupon_data) : '',
        createTime: now,
      }))
      if (rewardRows.length > 0) await tx.insert(mhSeasonReward).values(rewardRows)
    })
  } catch (e) {
    if (e instanceof SeasonAdminError) throw e
    console.error('[editSeason]', e)
    throw new SeasonAdminError('失败')
  }
}

// 对齐 SeasonController::del 软删
export async function delSeason(seasonId: number): Promise<void> {
  const [seasonModel] = await db
    .select({ seasonId: mhSeason.seasonId })
    .from(mhSeason)
    .where(eq(mhSeason.seasonId, seasonId))
    .limit(1)
  if (!seasonModel) throw new SeasonAdminError('数据不存在')

  const now = getHongKongNow()
  const [saved] = await db
    .update(mhSeason)
    .set({ status: STATUS_DELETE, updateTime: now })
    .where(eq(mhSeason.seasonId, seasonId))
    .returning({ seasonId: mhSeason.seasonId })
  if (!saved) throw new SeasonAdminError('失败')
}
