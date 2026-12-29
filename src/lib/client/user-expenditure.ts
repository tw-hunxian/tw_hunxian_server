import 'server-only'
import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser, mhUserExtend, mhUserProfitStatistics } from '@/db/schema'
import { getHongKongDateString } from '@/lib/common/hong-kong-time'

// 对齐 UserModel::getUserExpenditure + 三方体用的 mh_user.total_recharge
export async function getUserThreePartyExpenditure(uid: number): Promise<{
  day_profit: number
  total_profit: number
  total_recharge: number
}> {
  if (uid < 1) {
    return { day_profit: 0, total_profit: 0, total_recharge: 0 }
  }

  const ymd = getHongKongDateString()
  const [[dayRow], [extRow], [userRow]] = await Promise.all([
    db
      .select({ dayProfit: mhUserProfitStatistics.dayProfit })
      .from(mhUserProfitStatistics)
      .where(and(
        eq(mhUserProfitStatistics.uid, uid),
        eq(mhUserProfitStatistics.date, ymd),
      ))
      .limit(1),
    db
      .select({ totalProfit: mhUserExtend.totalProfit })
      .from(mhUserExtend)
      .where(eq(mhUserExtend.uid, uid))
      .limit(1),
    db
      .select({ totalRecharge: mhUser.totalRecharge })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1),
  ])

  return {
    day_profit: Number(dayRow?.dayProfit ?? 0),
    total_profit: Number(extRow?.totalProfit ?? 0),
    total_recharge: Number(userRow?.totalRecharge ?? 0),
  }
}

// 对齐旧版 $response->json()：仅接受顶层数组，不 unwrap .data
export function parseThreePartyPrizeList(json: unknown, num: number): unknown[] | null {
  if (!Array.isArray(json)) return null
  if (json.length !== num) return null
  return json
}
