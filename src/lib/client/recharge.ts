import { count, desc, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhRechargeOptions } from '@/db/schema'

export class RechargeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RechargeError'
  }
}

export type RechargeOptionItem = {
  recharge_options_id: number
  recharge_options: number
  gift_options: number
  status: number
}

// GET /recharge/getUserRechargeOPtions — 对齐 UserRechargeOptionsController::getUserRechargeOPtions
export async function listRechargeOptions(page: number, pageSize: number) {
  const where = eq(mhRechargeOptions.status, 0)
  const [countRow] = await db.select({ c: count() }).from(mhRechargeOptions).where(where)
  const total = Number(countRow?.c ?? 0)

  const rows = await db
    .select({
      rechargeOptionsId: mhRechargeOptions.rechargeOptionsId,
      rechargeOptions: mhRechargeOptions.rechargeOptions,
      giftOptions: mhRechargeOptions.giftOptions,
      status: mhRechargeOptions.status,
    })
    .from(mhRechargeOptions)
    .where(where)
    .orderBy(desc(mhRechargeOptions.createTime))
    .offset(pageSize * (page - 1))
    .limit(pageSize)

  const list: RechargeOptionItem[] = rows.map(row => ({
    recharge_options_id: row.rechargeOptionsId,
    recharge_options: row.rechargeOptions,
    gift_options: row.giftOptions,
    status: row.status,
  }))

  return { total, list }
}
