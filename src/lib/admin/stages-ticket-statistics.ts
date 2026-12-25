import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'

const STATUS_NORMAL = 0
const COMMON_USER = 0

function num(v: unknown): number {
  return Number(v ?? 0)
}

function andWhere(parts: SQL[]): SQL {
  if (parts.length === 0) return sql`TRUE`
  return sql.join(parts, sql` AND `)
}

// 对齐 StagesBarrierTicketsModel::getStagesTicket
export async function getStagesTicket(
  page: number,
  limit: number,
  name: string,
  code: string,
) {
  const parts: SQL[] = [
    sql`s.status = ${STATUS_NORMAL}`,
    sql`u.user_identity = ${COMMON_USER}`,
    sql`sbt.ticket > 0`,
  ]
  if (name) parts.push(sql`s.name LIKE ${`%${name}%`}`)
  if (code) parts.push(sql`u.code = ${code}`)
  const where = andWhere(parts)
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM (
      SELECT u.uid
      FROM mh_stages_barrier_tickets AS sbt
      LEFT JOIN mh_user AS u ON sbt.uid = u.uid
      LEFT JOIN mh_stages AS s ON sbt.stages_id = s.stages_id
      WHERE ${where}
      GROUP BY u.uid
    ) t
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      u.uid,
      u.code,
      u.nickname,
      u.phone,
      COALESCE(SUM(sbt.ticket), 0)::int AS total_ticket
    FROM mh_stages_barrier_tickets AS sbt
    LEFT JOIN mh_user AS u ON sbt.uid = u.uid
    LEFT JOIN mh_stages AS s ON sbt.stages_id = s.stages_id
    WHERE ${where}
    GROUP BY u.uid, u.code, u.nickname, u.phone
    ORDER BY total_ticket DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list = (listRows.rows as Array<Record<string, unknown>>).map(r => ({
    uid: num(r.uid),
    code: String(r.code ?? ''),
    nickname: String(r.nickname ?? ''),
    phone: String(r.phone ?? ''),
    total_ticket: num(r.total_ticket),
  }))

  return { total, page, limit, list }
}

// 对齐 StagesBarrierTicketsModel::getStagesTicketList
export async function getStagesTicketList(
  page: number,
  limit: number,
  uid: number,
  name: string,
) {
  const parts: SQL[] = [
    sql`s.status = ${STATUS_NORMAL}`,
    sql`sbt.uid = ${uid}`,
    sql`sbt.ticket > 0`,
  ]
  if (name) parts.push(sql`s.name LIKE ${`%${name}%`}`)
  const where = andWhere(parts)
  const offset = (page - 1) * limit

  const totalRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM (
      SELECT s.stages_id
      FROM mh_stages_barrier_tickets AS sbt
      LEFT JOIN mh_stages AS s ON sbt.stages_id = s.stages_id
      WHERE ${where}
      GROUP BY s.stages_id
    ) t
  `)
  const total = num((totalRows.rows[0] as { total?: number } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      s.stages_id,
      s.name,
      COALESCE(SUM(sbt.ticket), 0)::int AS total_ticket
    FROM mh_stages_barrier_tickets AS sbt
    LEFT JOIN mh_stages AS s ON sbt.stages_id = s.stages_id
    WHERE ${where}
    GROUP BY s.stages_id, s.name
    ORDER BY total_ticket DESC
    OFFSET ${offset} LIMIT ${limit}
  `)

  const list = (listRows.rows as Array<Record<string, unknown>>).map(r => ({
    stages_id: num(r.stages_id),
    name: String(r.name ?? ''),
    total_ticket: num(r.total_ticket),
  }))

  return { total, page, limit, list }
}

// 对齐 StagesBarrierTicketsModel::getStagesTicketDetail
export async function getStagesTicketDetail(stagesId: number, uid: number) {
  const rows = await db.execute(sql`
    SELECT
      s.stages_id,
      s.name,
      sb.barrier_num,
      sbt.ticket
    FROM mh_stages_barrier_tickets AS sbt
    LEFT JOIN mh_stages AS s ON sbt.stages_id = s.stages_id
    LEFT JOIN mh_stages_barrier AS sb ON sbt.stages_barrier_id = sb.stages_barrier_id
    WHERE s.status = ${STATUS_NORMAL}
      AND sbt.stages_id = ${stagesId}
      AND sbt.uid = ${uid}
      AND sbt.ticket > 0
    ORDER BY sb.barrier_num ASC
  `)

  return (rows.rows as Array<Record<string, unknown>>).map(r => ({
    stages_id: num(r.stages_id),
    name: String(r.name ?? ''),
    barrier_num: num(r.barrier_num),
    ticket: num(r.ticket),
  }))
}
