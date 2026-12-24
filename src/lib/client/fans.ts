import 'server-only'
import { and, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhIntegralLog, mhUser } from '@/db/schema'
import { fenToYuan } from '@/lib/client/format'
import {
  dbTimestampGte,
  dbTimestampLte,
  getHongKongDateString,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'

export class FansError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FansError'
  }
}

const USER_RECHARGE = 100 // IntegralLogModel::USER_RECHARGE
const TYPE_ADD = 1
const TYPE_SUB = 2
// 无限/一番/DIY/闯关/箱中箱/钥匙/魔王/对对碰
const CRYSTAL_SOURCE_IDS = [1, 2, 3, 4, 8, 17, 18, 20] as const

function assertAnchor(userIdentity: number) {
  if (userIdentity !== 1 && userIdentity !== 2) {
    throw new FansError('只有營銷人員和主播可以訪問該功能')
  }
}

// GET /fans/statistics — 对齐 FansController::fansStatistics
export async function getFansStatistics(uid: number, userIdentity: number) {
  assertAnchor(userIdentity)

  const [totalRow] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(mhUser)
    .where(eq(mhUser.pid, uid))

  const today = getHongKongDateString()
  const todayStart = `${today}T00:00:00+08:00`
  const todayEnd = `${today}T23:59:59+08:00`

  const [todayRow] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(mhUser)
    .where(and(
      eq(mhUser.pid, uid),
      dbTimestampGte(mhUser.createTime, todayStart),
      dbTimestampLte(mhUser.createTime, todayEnd),
    ))

  return {
    total_fans: Number(totalRow?.c ?? 0),
    today_new_fans: Number(todayRow?.c ?? 0),
  }
}

export type FansListParams = {
  page: number
  pageSize: number
  code?: string
  startDate?: string
  endDate?: string
}

// GET /fans/consumption — 对齐 FansController::fansConsumption
export async function getFansConsumption(uid: number, userIdentity: number, params: FansListParams) {
  assertAnchor(userIdentity)

  const { page, pageSize, code, startDate, endDate } = params

  if (startDate && endDate) {
    // 前端传 YYYY-MM-DD HH:mm:ss，按东八区墙钟解析
    const toMs = (s: string) => {
      const normalized = s.includes('T') ? s : s.replace(' ', 'T')
      const withTz = /(Z|[+-]\d{2}:\d{2})$/i.test(normalized) ? normalized : `${normalized}+08:00`
      return Date.parse(withTz)
    }
    const span = toMs(endDate) - toMs(startDate)
    if (!(span >= 0) || span > 31 * 86400 * 1000) {
      throw new FansError('時間跨度不能超過一個月！')
    }
  }

  const fanConditions = [eq(mhUser.pid, uid), eq(mhUser.userIdentity, 0)]
  if (code) fanConditions.push(eq(mhUser.code, code))

  const fans = await db
    .select({ uid: mhUser.uid, code: mhUser.code, nickname: mhUser.nickname })
    .from(mhUser)
    .where(and(...fanConditions))

  const total = fans.length
  if (total === 0) {
    return { list: [], total: 0, page, page_size: pageSize }
  }

  const fanUids = fans.map(f => f.uid)
  const flowMap = new Map<number, { code: string, nickname: string, crystal_flow: number, recharge: number }>()
  for (const fan of fans) {
    flowMap.set(fan.uid, {
      code: fan.code,
      nickname: fan.nickname,
      crystal_flow: 0,
      recharge: 0,
    })
  }

  // 对齐 PHP：按粉丝 uid 聚合充值(type=1 source=100)与水晶消费(type=2 指定玩法)
  const crystalIds = CRYSTAL_SOURCE_IDS.join(',')
  const dateConds = []
  if (startDate && endDate) {
    const toHkInput = (s: string) => {
      const normalized = s.includes('T') ? s : s.replace(' ', 'T')
      return /(Z|[+-]\d{2}:\d{2})$/i.test(normalized) ? normalized : `${normalized}+08:00`
    }
    dateConds.push(dbTimestampGte(mhIntegralLog.createTime, toHongKongTimestamp(toHkInput(startDate))))
    dateConds.push(dbTimestampLte(mhIntegralLog.createTime, toHongKongTimestamp(toHkInput(endDate))))
  }

  const rows = await db
    .select({
      uid: mhIntegralLog.uid,
      recharge: sql<number>`COALESCE(SUM(CASE WHEN ${mhIntegralLog.type} = ${TYPE_ADD} AND ${mhIntegralLog.sourceId} = ${USER_RECHARGE} THEN ${mhIntegralLog.num} ELSE 0 END), 0)`,
      crystalFlow: sql<number>`COALESCE(SUM(CASE WHEN ${mhIntegralLog.type} = ${TYPE_SUB} AND ${mhIntegralLog.sourceId} IN (${sql.raw(crystalIds)}) THEN ${mhIntegralLog.num} ELSE 0 END), 0)`,
    })
    .from(mhIntegralLog)
    .where(and(
      sql`${mhIntegralLog.uid} IN (${sql.join(fanUids.map(id => sql`${id}`), sql`, `)})`,
      ...dateConds,
    ))
    .groupBy(mhIntegralLog.uid)

  for (const row of rows) {
    const item = flowMap.get(row.uid)
    if (!item) continue
    item.crystal_flow = Number(row.crystalFlow)
    item.recharge = Number(row.recharge)
  }

  const sorted = [...flowMap.values()].sort((a, b) => b.crystal_flow - a.crystal_flow)
  const offset = (page - 1) * pageSize
  const sliced = sorted.slice(offset, offset + pageSize)

  return {
    list: sliced.map(item => ({
      code: item.code,
      nickname: item.nickname,
      crystal_flow: fenToYuan(item.crystal_flow),
      recharge: fenToYuan(item.recharge),
    })),
    total,
    page,
    page_size: pageSize,
  }
}
