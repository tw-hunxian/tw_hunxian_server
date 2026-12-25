import { asc, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhVipRule } from '@/db/schema'

const STATUS_NORMAL = 0

// 对齐 UserController::getDrop（vip_list 部分）
export async function getUserDropList(): Promise<{ vip_list: number[] }> {
  const rows = await db
    .select({ vipLevel: mhVipRule.vipLevel })
    .from(mhVipRule)
    .where(eq(mhVipRule.status, STATUS_NORMAL))
    .orderBy(asc(mhVipRule.vipLevel))

  return {
    vip_list: rows.map(r => r.vipLevel),
  }
}
