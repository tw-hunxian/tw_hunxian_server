import { and, count, desc, eq, like } from 'drizzle-orm'
import { db } from '@/db'
import { mhMessage } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

export class MessageAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MessageAdminError'
  }
}

const MESSAGE_IS_ALL_YES = 1 // 平台全员

type MessageRow = typeof mhMessage.$inferSelect

function rowToListItem(r: MessageRow) {
  return {
    message_id: r.messageId,
    title: r.title,
    content: r.content,
    is_release: r.isRelease,
    to_uid: r.toUid,
    is_all: r.isAll,
    weigh: r.weigh,
    create_time: r.createTime ? formatTs(r.createTime) : null,
    // update_time 对齐旧 Model $hidden，不返回
  }
}

export async function getMessageList(input: { page: number, limit: number, title: string }) {
  const page = input.page > 0 ? input.page : 1
  const limit = input.limit > 0 ? input.limit : 20
  const offset = (page - 1) * limit
  const title = input.title.trim()

  const where = title
    ? and(eq(mhMessage.isAll, MESSAGE_IS_ALL_YES), like(mhMessage.title, `%${title}%`))
    : eq(mhMessage.isAll, MESSAGE_IS_ALL_YES)

  const [totalRow] = await db.select({ total: count() }).from(mhMessage).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select()
    .from(mhMessage)
    .where(where)
    .orderBy(desc(mhMessage.weigh), desc(mhMessage.messageId))
    .limit(limit)
    .offset(offset)

  return { total, page, limit, list: rows.map(rowToListItem) }
}

export async function addMessage(input: {
  title: string
  content: string
  is_release: number
  weigh: number
}) {
  const now = getHongKongNow()
  await db.insert(mhMessage).values({
    title: input.title,
    content: input.content,
    isRelease: input.is_release,
    isAll: MESSAGE_IS_ALL_YES,
    weigh: input.weigh,
    createTime: now,
  })
}

export async function editMessage(input: {
  message_id: number
  title: string
  content: string
  is_release: number
  weigh: number
}) {
  const [row] = await db
    .select({ messageId: mhMessage.messageId })
    .from(mhMessage)
    .where(eq(mhMessage.messageId, input.message_id))
    .limit(1)
  if (!row) throw new MessageAdminError('数据不存在')

  await db
    .update(mhMessage)
    .set({
      title: input.title,
      content: input.content,
      isRelease: input.is_release,
      weigh: input.weigh,
      updateTime: getHongKongNow(),
    })
    .where(eq(mhMessage.messageId, input.message_id))
}

export async function delMessage(messageId: number) {
  const [row] = await db
    .select({ messageId: mhMessage.messageId })
    .from(mhMessage)
    .where(eq(mhMessage.messageId, messageId))
    .limit(1)
  if (!row) throw new MessageAdminError('数据不存在')

  // 对齐旧 Eloquent delete：物理删除
  await db.delete(mhMessage).where(eq(mhMessage.messageId, messageId))
}
