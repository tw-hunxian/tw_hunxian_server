import 'server-only'
import { and, count, desc, eq, inArray, or } from 'drizzle-orm'
import { db } from '@/db'
import { mhMessage, mhMessageUserLookRecord } from '@/db/schema'

// 消息可见范围：已发布，且为平台全员消息（is_all）或发给当前用户的个人消息（to_uid）
function visibleToUser(uid: number) {
  return and(
    eq(mhMessage.isRelease, 1),
    or(eq(mhMessage.isAll, 1), eq(mhMessage.toUid, uid)),
  )
}

// 时间统一按香港墙钟输出为 YYYY-MM-DD HH:mm:ss，与旧版 Y-m-d H:i:s 一致
function formatHongKongTime(date: Date | null): string {
  if (!date) return ''
  return date.toLocaleString('sv-SE', { timeZone: 'Asia/Hong_Kong' })
}

// 取出一批消息中已读的 message_id 集合
async function getReadMessageIds(uid: number, messageIds: number[]): Promise<Set<number>> {
  if (messageIds.length === 0) return new Set()
  const rows = await db
    .select({ messageId: mhMessageUserLookRecord.messageId })
    .from(mhMessageUserLookRecord)
    .where(and(eq(mhMessageUserLookRecord.uid, uid), inArray(mhMessageUserLookRecord.messageId, messageIds)))
  return new Set(rows.map(row => row.messageId))
}

// 消息列表：返回数组（与旧版 success($data) 的结构一致，不含 total）
export async function getMessageList(uid: number, page: number, pageSize: number) {
  const rows = await db
    .select({
      message_id: mhMessage.messageId,
      title: mhMessage.title,
      content: mhMessage.content,
      createTime: mhMessage.createTime,
    })
    .from(mhMessage)
    .where(visibleToUser(uid))
    // 排序与旧版 getClientMessageList 一致：weigh 降序，再按创建时间降序
    .orderBy(desc(mhMessage.weigh), desc(mhMessage.createTime))
    .limit(pageSize)
    .offset(pageSize * (page - 1))

  const readIds = await getReadMessageIds(uid, rows.map(row => row.message_id))
  return rows.map(({ createTime, ...row }) => ({
    ...row,
    create_time: formatHongKongTime(createTime),
    is_read: readIds.has(row.message_id) ? 1 : 0,
  }))
}

// 未读数 = 可见消息总数 - 已读数，最小为 0
export async function getUnreadCount(uid: number): Promise<number> {
  const [{ total }] = await db.select({ total: count() }).from(mhMessage).where(visibleToUser(uid))
  // 旧版已读数只关联已发布消息，不限定是否发给当前用户，此处保持原逻辑（疑似旧问题，待确认）
  const [{ read }] = await db
    .select({ read: count() })
    .from(mhMessageUserLookRecord)
    .innerJoin(mhMessage, eq(mhMessage.messageId, mhMessageUserLookRecord.messageId))
    .where(and(eq(mhMessageUserLookRecord.uid, uid), eq(mhMessage.isRelease, 1)))
  return Math.max(total - read, 0)
}

// 标记已读：消息不存在或未发布返回 false；已读过则不重复插入
export async function markMessageRead(uid: number, messageId: number): Promise<boolean> {
  const [message] = await db
    .select({ messageId: mhMessage.messageId })
    .from(mhMessage)
    .where(and(eq(mhMessage.messageId, messageId), eq(mhMessage.isRelease, 1)))
    .limit(1)
  if (!message) return false

  // 旧版同样不校验消息是否发给当前用户，保持原逻辑（疑似旧问题，待确认）
  const [exists] = await db
    .select({ id: mhMessageUserLookRecord.messageUserLookRecordId })
    .from(mhMessageUserLookRecord)
    .where(and(eq(mhMessageUserLookRecord.uid, uid), eq(mhMessageUserLookRecord.messageId, messageId)))
    .limit(1)
  if (!exists) {
    await db.insert(mhMessageUserLookRecord).values({ uid, messageId, createTime: new Date() })
  }
  return true
}
