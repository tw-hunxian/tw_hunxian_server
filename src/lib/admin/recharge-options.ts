import { count, asc, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhRechargeOptions } from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

export class RechargeOptionsAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RechargeOptionsAdminError'
  }
}

const STATUS_NORMAL = 0
const STATUS_DELETE = 1

// 对齐 RechargeOptionsModel::getList
export async function getRechargeOptionsList(page: number, limit: number) {
  const p = page > 0 ? page : 1
  const l = limit > 0 ? limit : 20
  const offset = (p - 1) * l

  const where = eq(mhRechargeOptions.status, STATUS_NORMAL)
  const [totalRow] = await db.select({ total: count() }).from(mhRechargeOptions).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select()
    .from(mhRechargeOptions)
    .where(where)
    .orderBy(asc(mhRechargeOptions.rechargeOptionsId))
    .limit(l)
    .offset(offset)

  const list = rows.map((r) => ({
    recharge_options_id: r.rechargeOptionsId,
    recharge_options: r.rechargeOptions,
    gift_options: r.giftOptions,
    status: r.status,
    create_time: r.createTime ? formatTs(r.createTime) : null,
  }))

  return { total, page: p, limit: l, list }
}

// 对齐 RechargeOptionsController::add
export async function addRechargeOptions(rechargeOptionsYuan: number, giftOptionsYuan: number) {
  await db.insert(mhRechargeOptions).values({
    rechargeOptions: yuanToFen(rechargeOptionsYuan),
    giftOptions: yuanToFen(giftOptionsYuan),
    status: STATUS_NORMAL,
    createTime: getHongKongNow(),
  })
}

// 对齐 RechargeOptionsController::edit
export async function editRechargeOptions(
  rechargeOptionsId: number,
  rechargeOptionsYuan: number,
  giftOptionsYuan: number,
) {
  const [row] = await db
    .select({ id: mhRechargeOptions.rechargeOptionsId })
    .from(mhRechargeOptions)
    .where(eq(mhRechargeOptions.rechargeOptionsId, rechargeOptionsId))
    .limit(1)
  if (!row) throw new RechargeOptionsAdminError('充值选项未找到')

  await db
    .update(mhRechargeOptions)
    .set({
      rechargeOptions: yuanToFen(rechargeOptionsYuan),
      giftOptions: yuanToFen(giftOptionsYuan),
      updateTime: getHongKongNow(),
    })
    .where(eq(mhRechargeOptions.rechargeOptionsId, rechargeOptionsId))
}

// 对齐 RechargeOptionsController::del — 软删
export async function delRechargeOptions(rechargeOptionsId: number) {
  const [row] = await db
    .select({ id: mhRechargeOptions.rechargeOptionsId })
    .from(mhRechargeOptions)
    .where(eq(mhRechargeOptions.rechargeOptionsId, rechargeOptionsId))
    .limit(1)
  if (!row) throw new RechargeOptionsAdminError('充值选项未找到')

  await db
    .update(mhRechargeOptions)
    .set({ status: STATUS_DELETE })
    .where(eq(mhRechargeOptions.rechargeOptionsId, rechargeOptionsId))
}
