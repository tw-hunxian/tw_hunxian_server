import { count, desc, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhRollLimit, mhUser } from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

export class RollLimitAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RollLimitAdminError'
  }
}

// 对齐 RollLimitModel::getList
export async function getRollLimitList(page: number, limit: number) {
  const p = page > 0 ? page : 1
  const l = limit > 0 ? limit : 20
  const offset = (p - 1) * l

  const [totalRow] = await db.select({ total: count() }).from(mhRollLimit)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      roll_limit_id: mhRollLimit.rollLimitId,
      uid: mhRollLimit.uid,
      daily_limit_money: mhRollLimit.dailyLimitMoney,
      create_time: mhRollLimit.createTime,
      code: mhUser.code,
      nickname: mhUser.nickname,
    })
    .from(mhRollLimit)
    .leftJoin(mhUser, eq(mhUser.uid, mhRollLimit.uid))
    .orderBy(desc(mhRollLimit.rollLimitId))
    .limit(l)
    .offset(offset)

  const list = rows.map((r) => ({
    roll_limit_id: r.roll_limit_id,
    uid: r.uid,
    daily_limit_money: r.daily_limit_money,
    create_time: r.create_time ? formatTs(r.create_time) : null,
    code: r.code ?? '',
    nickname: r.nickname ?? '',
  }))

  return { total, page: p, limit: l, list }
}

// 对齐 RollLimitController::addRollLimit
export async function addRollLimit(uid: number, dailyLimitMoneyYuan: number) {
  const [exists] = await db
    .select({ id: mhRollLimit.rollLimitId })
    .from(mhRollLimit)
    .where(eq(mhRollLimit.uid, uid))
    .limit(1)
  if (exists) throw new RollLimitAdminError('此用户已经存在限额')

  await db.insert(mhRollLimit).values({
    uid,
    dailyLimitMoney: yuanToFen(dailyLimitMoneyYuan),
    createTime: getHongKongNow(),
  })
}

// 对齐 RollLimitController::editRollLimit
export async function editRollLimit(rollLimitId: number, dailyLimitMoneyYuan: number) {
  const [row] = await db
    .select({ id: mhRollLimit.rollLimitId })
    .from(mhRollLimit)
    .where(eq(mhRollLimit.rollLimitId, rollLimitId))
    .limit(1)
  if (!row) throw new RollLimitAdminError('用户未找到')

  await db
    .update(mhRollLimit)
    .set({ dailyLimitMoney: yuanToFen(dailyLimitMoneyYuan) })
    .where(eq(mhRollLimit.rollLimitId, rollLimitId))
}

// 对齐 RollLimitController::delRollLimit — 物理删除
export async function delRollLimit(rollLimitId: number) {
  const [row] = await db
    .select({ id: mhRollLimit.rollLimitId })
    .from(mhRollLimit)
    .where(eq(mhRollLimit.rollLimitId, rollLimitId))
    .limit(1)
  if (!row) throw new RollLimitAdminError('数据未找到')

  await db.delete(mhRollLimit).where(eq(mhRollLimit.rollLimitId, rollLimitId))
}
