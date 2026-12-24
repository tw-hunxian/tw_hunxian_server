import 'server-only'
import { count, desc, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhGiveOrder, mhGiveOrderRecord, mhGoods, mhUser } from '@/db/schema'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { toHongKongTimestamp } from '@/lib/common/hong-kong-time'

export type PrizeGiveAction = 'give' | 'receive'

function formatHongKongTime(date: Date | string | null | undefined): string {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  return toHongKongTimestamp(d).replace('T', ' ').slice(0, 19) // YYYY-MM-DD HH:mm:ss
}

// GET /user/prizeGiveRecord — 对齐 GiveOrderModel::getClientPrizeGiveRecord + UserService::prizeGiveRecordHandle
export async function getPrizeGiveRecord(
  uid: number,
  page: number,
  pageSize: number,
  action: PrizeGiveAction,
) {
  const where = action === 'receive'
    ? eq(mhGiveOrder.receiveUid, uid)
    : eq(mhGiveOrder.giveUid, uid)

  const [totalRow] = await db.select({ c: count() }).from(mhGiveOrder).where(where)
  const total = Number(totalRow?.c ?? 0)

  const rows = await db
    .select()
    .from(mhGiveOrder)
    .where(where)
    .orderBy(desc(mhGiveOrder.giveOrderId))
    .limit(pageSize)
    .offset(pageSize * (page - 1))

  if (rows.length === 0) {
    return { page, page_size: pageSize, total, list: [] as Record<string, unknown>[] }
  }

  const [self] = await db
    .select({
      uid: mhUser.uid,
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
    })
    .from(mhUser)
    .where(eq(mhUser.uid, uid))
    .limit(1)

  const domain = await getSourceDomainName()
  const selfNickname = self?.nickname || ''
  const selfAvatar = getFullPath(self?.avatar || '', domain)

  const otherUids = [...new Set(
    rows.map(r => (action === 'receive' ? Number(r.giveUid) : Number(r.receiveUid))),
  )]
  const others = otherUids.length > 0
    ? await db
      .select({
        uid: mhUser.uid,
        nickname: mhUser.nickname,
        avatar: mhUser.avatar,
      })
      .from(mhUser)
      .where(inArray(mhUser.uid, otherUids))
    : []
  const otherMap = new Map(others.map(u => [Number(u.uid), u]))

  const list: Record<string, unknown>[] = []
  for (const item of rows) {
    const giveOrderId = Number(item.giveOrderId)
    const other = action === 'receive'
      ? otherMap.get(Number(item.giveUid))
      : otherMap.get(Number(item.receiveUid))

    const giveUserNickname = action === 'receive' ? (other?.nickname || '') : selfNickname
    const giveUserAvatar = action === 'receive'
      ? getFullPath(other?.avatar || '', domain)
      : selfAvatar
    const receiveUserNickname = action === 'receive' ? selfNickname : (other?.nickname || '')
    const receiveUserAvatar = action === 'receive'
      ? selfAvatar
      : getFullPath(other?.avatar || '', domain)

    const prizeRows = await db
      .select({
        goods_id: mhGoods.goodsId,
        name: mhGoods.name,
        cover_pic: mhGoods.coverPic,
        num: count(mhGiveOrderRecord.giveOrderRecordId),
      })
      .from(mhGiveOrderRecord)
      .leftJoin(mhGoods, eq(mhGiveOrderRecord.goodsId, mhGoods.goodsId))
      .where(eq(mhGiveOrderRecord.giveOrderId, giveOrderId))
      .groupBy(mhGoods.goodsId, mhGoods.name, mhGoods.coverPic)

    list.push({
      give_order_id: giveOrderId,
      give_uid: Number(item.giveUid),
      receive_uid: Number(item.receiveUid),
      num: Number(item.num),
      total_cost_price: fenToYuan(Number(item.totalCostPrice)),
      total_recovery_price: fenToYuan(Number(item.totalRecoveryPrice)),
      create_time: formatHongKongTime(item.createTime),
      give_user_nickname: giveUserNickname,
      give_user_avatar: giveUserAvatar,
      receive_user_nickname: receiveUserNickname,
      receive_user_avatar: receiveUserAvatar,
      prize_list: prizeRows.map(p => ({
        goods_id: Number(p.goods_id ?? 0),
        name: p.name || '',
        cover_pic: getFullPath(p.cover_pic || '', domain),
        num: Number(p.num),
      })),
      action,
    })
  }

  return { page, page_size: pageSize, total, list }
}
