import { and, desc, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoods, mhRoll, mhRollPrize, mhUser } from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { fenToYuan, getFullPath, getSourceDomainName } from '@/lib/client/format'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/roll/getHomeRoll — 1:1 迁移自 RollController::getHomeRoll + RollService::homeRollHandle
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const topNum = Number(params.get('top_num') ?? 5)

  if (!Number.isInteger(topNum) || topNum < 1) return fail('數量參數錯誤')

  const isShowOpenRoll = Number(await getConfigValue('is_show_open_roll', '0'))
  if (!isShowOpenRoll) {
    return ok(null)
  }

  const [room] = await db
    .select({
      roll_id: mhRoll.rollId,
      uid: mhRoll.uid,
      title: mhRoll.title,
      cover_pic: mhRoll.coverPic,
      start_time: mhRoll.startTime,
      end_time: mhRoll.endTime,
      attr_type: mhRoll.attrType,
      is_official: mhRoll.isOfficial,
      is_home: mhRoll.isHome,
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
    })
    .from(mhRoll)
    .leftJoin(mhUser, eq(mhUser.uid, mhRoll.uid))
    .where(and(
      eq(mhRoll.isHome, 1),
      eq(mhRoll.isOpen, 0),
      eq(mhRoll.isRelease, 1),
      eq(mhRoll.isReject, 2), // 2 审核通过，与旧库 RollModel::IS_REJECT_PASS 一致；1 为驳回
      eq(mhRoll.status, 0),
    ))
    .limit(1)

  if (!room) {
    return ok(null)
  }

  const prizeRows = await db
    .select({
      goods_id: mhGoods.goodsId,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      num: mhRollPrize.num,
    })
    .from(mhRollPrize)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhRollPrize.attrValue))
    .where(and(eq(mhRollPrize.rollId, room.roll_id), eq(mhRollPrize.attrType, 1)))
    .orderBy(desc(mhGoods.recoveryPrice))
    .limit(topNum)

  const domain = await getSourceDomainName()
  return ok({
    ...room,
    cover_pic: getFullPath(room.cover_pic, domain),
    avatar: getFullPath(room.avatar, domain),
    top_list: prizeRows.map(item => ({
      goods_id: item.goods_id,
      price: fenToYuan(item.goods_id), // 疑似旧代码 bug：原 RollService::homeRollHandle 用 goods_id 传给 fenToYuan，暂按原逻辑保留
      cost_price: fenToYuan(item.cost_price),
      recovery_price: fenToYuan(item.recovery_price),
      name: item.name ?? '',
      cover_pic: getFullPath(item.cover_pic, domain),
    })),
  })
}
