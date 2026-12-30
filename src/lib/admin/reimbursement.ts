import { and, count, desc, eq, like } from 'drizzle-orm'
import { db } from '@/db'
import { mhAdmin, mhReimbursement } from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import {
  dbTimestampGte,
  dbTimestampLte,
  getHongKongNow,
  parseHongKongDatetimeLocal,
} from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

export class ReimbursementAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ReimbursementAdminError'
  }
}

const STATUS_NORMAL = 0
const STATUS_DELETE = 1

function parseInputTime(raw: string): Date {
  const d = parseHongKongDatetimeLocal(raw)
  if (!d) throw new ReimbursementAdminError('报销时间格式不正确')
  return d
}

export async function getReimbursementList(input: {
  page: number
  limit: number
  input: string
  name: string
  status: number | ''
  start_time: string
  end_time: string
}) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit

  const status = input.status === STATUS_DELETE ? STATUS_DELETE : STATUS_NORMAL
  const parts = [eq(mhReimbursement.status, status)]

  const purpose = input.input.trim()
  if (purpose) parts.push(like(mhReimbursement.input, `%${purpose}%`))

  const name = input.name.trim()
  if (name) parts.push(eq(mhAdmin.nickname, name))

  if (input.start_time && input.end_time) {
    const start = parseHongKongDatetimeLocal(input.start_time) ?? input.start_time
    const end = parseHongKongDatetimeLocal(input.end_time) ?? input.end_time
    parts.push(dbTimestampGte(mhReimbursement.inputTime, start))
    parts.push(dbTimestampLte(mhReimbursement.inputTime, end))
  }

  const where = and(...parts)

  const [totalRow] = await db
    .select({ total: count() })
    .from(mhReimbursement)
    .leftJoin(mhAdmin, eq(mhAdmin.adminId, mhReimbursement.createUser))
    .where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      rbsId: mhReimbursement.rbsId,
      input: mhReimbursement.input,
      price: mhReimbursement.price,
      textarea: mhReimbursement.textarea,
      status: mhReimbursement.status,
      inputTime: mhReimbursement.inputTime,
      updateTime: mhReimbursement.updateTime,
      createUser: mhReimbursement.createUser,
      updateUser: mhReimbursement.updateUser,
      nickname: mhAdmin.nickname,
    })
    .from(mhReimbursement)
    .leftJoin(mhAdmin, eq(mhAdmin.adminId, mhReimbursement.createUser))
    .where(where)
    .orderBy(desc(mhReimbursement.rbsId))
    .limit(limit)
    .offset(offset)

  return {
    total,
    page,
    limit,
    list: rows.map(r => ({
      rbs_id: r.rbsId,
      input: r.input,
      price: r.price,
      textarea: r.textarea,
      status: r.status,
      input_time: r.inputTime ? formatTs(r.inputTime) : null,
      update_time: r.updateTime ? formatTs(r.updateTime) : null,
      create_user: r.createUser,
      update_user: r.updateUser,
      nickname: r.nickname ?? null,
    })),
  }
}

export async function addReimbursement(input: {
  input: string
  price: number
  input_time: string
  textarea: string
  adminId: number
}) {
  const now = getHongKongNow()
  const inputTime = parseInputTime(input.input_time)
  await db.insert(mhReimbursement).values({
    input: input.input,
    price: yuanToFen(input.price),
    textarea: input.textarea,
    inputTime,
    createUser: input.adminId,
    updateUser: 0,
    status: STATUS_NORMAL,
    updateTime: now,
  })
}

export async function editReimbursement(input: {
  rbs_id: number
  input: string
  price: number
  input_time: string
  textarea: string
  adminId: number
}) {
  const [row] = await db
    .select({ rbsId: mhReimbursement.rbsId })
    .from(mhReimbursement)
    .where(eq(mhReimbursement.rbsId, input.rbs_id))
    .limit(1)
  if (!row) throw new ReimbursementAdminError('請正確輸入 rbs_id')

  const inputTime = parseInputTime(input.input_time)
  await db
    .update(mhReimbursement)
    .set({
      input: input.input,
      price: yuanToFen(input.price),
      textarea: input.textarea,
      inputTime,
      updateUser: input.adminId,
      updateTime: getHongKongNow(),
    })
    .where(eq(mhReimbursement.rbsId, input.rbs_id))
}

export async function delReimbursement(rbsId: number) {
  const [row] = await db
    .select({ rbsId: mhReimbursement.rbsId })
    .from(mhReimbursement)
    .where(and(eq(mhReimbursement.rbsId, rbsId), eq(mhReimbursement.status, STATUS_NORMAL)))
    .limit(1)
  if (!row) throw new ReimbursementAdminError('請正確輸入 rbs_id')

  await db
    .update(mhReimbursement)
    .set({ status: STATUS_DELETE, updateTime: getHongKongNow() })
    .where(eq(mhReimbursement.rbsId, rbsId))
}
