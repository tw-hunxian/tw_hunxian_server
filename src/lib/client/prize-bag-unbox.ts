import 'server-only'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundlessOrder,
  mhBoutique,
  mhCasingBox,
  mhCasingBoxPrize,
  mhCasingOrder,
  mhDiyOrder,
  mhGoods,
  mhGoodsBoxPrize,
  mhKingOrder,
  mhLimitedOrder,
  mhPrizeBag,
  mhStagesOrder,
  mhTaskRewardReceiveLog,
  mhTouchOrder,
  mhUserOpenGoodsBoxRecords,
} from '@/db/schema'
import { fenToYuan, getFullPath, getSourceDomainName, intToPercentage } from '@/lib/client/format'
import { addUserExhibitionLightupRecords } from '@/lib/client/limited-side-effects'
import { drawWithoutStock } from '@/lib/client/lottery-rand'
import {
  ACTION_STATUS_GOODSBOX,
  ACTION_STATUS_NORMAL,
  ACTION_STATUS_UNBOX,
} from '@/lib/client/prize-bag'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const GOODS_TYPE_BOX = 4
const STATUS_NORMAL = 0
const ATTR_TYPE_BOX = 2
const ATTR_TYPE_GOODS = 1
const IS_UNBOX_NO = 0
const IS_UNBOX_YES = 1
const BOUTIQUE_KEY_CASING = 'casing'
const BOUTIQUE_KEY_BOUNDLESS = 'boundless'
const OPEN_TYPE_MANUAL = 0

const SOURCE_BOUNDLESS = 1
const SOURCE_LIMITED = 2
const SOURCE_DIY = 4
const SOURCE_STAGES = 5
const SOURCE_CASING = 6
const SOURCE_GOLDENKEY = 11
const SOURCE_KING = 12
const SOURCE_TOUCH = 13
const SOURCE_BOX_ACTIVITY = 14
const SOURCE_GUARANTEE = 16
const SOURCE_VIP_LEVEL = 17
const SOURCE_GAME = 19
const SOURCE_ID_VIP = 3 // TaskRewardReceiveLogModel::SOURCE_ID_VIP
const REWARD_TYPE_GOODS = 1

const PLAY_SOURCES_FOR_EXHIBITION = [
  SOURCE_BOUNDLESS,
  SOURCE_LIMITED,
  SOURCE_DIY,
  SOURCE_STAGES,
  SOURCE_CASING,
  SOURCE_GOLDENKEY,
  SOURCE_KING,
  SOURCE_TOUCH,
  SOURCE_GAME,
]

export class PrizeBagUnboxError extends Error {
  constructor(message: string, public code = 1) {
    super(message)
    this.name = 'PrizeBagUnboxError'
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type LevelPrizeGroup = {
  level_key: number
  level_name: string
  probability: number
  prize_list: Array<{
    goods_id: number
    name: string
    cover_pic: string
    price: number
    cost_price?: number
    recovery_price?: number
    level: number
    probability: number
    goods_type?: number
    is_presale?: number
  }>
}

type OpenPrizeItem = {
  name: string
  cover_pic: string
  price?: number
  recovery_price?: number
  level: number
  level_name: string
  cost_price?: number
  animation_url?: string
}

async function withUserLock<T>(uid: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (!locked) throw new PrizeBagUnboxError('操作過於頻繁,請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
}

async function getLevelsByKey(categoryKey: string) {
  const rows = await db
    .select({
      level_key: mhBoutique.levelKey,
      level_name: mhBoutique.levelName,
    })
    .from(mhBoutique)
    .where(eq(mhBoutique.levelCategoryKey, categoryKey))
    .orderBy(asc(mhBoutique.boutiqueId))
  return rows.map(r => ({
    level_key: Number(r.level_key),
    level_name: r.level_name ?? '',
  }))
}

function buildLevelGroups(
  levels: Array<{ level_key: number, level_name: string }>,
  prizes: Array<{
    goods_id: number
    name: string
    cover_pic: string
    price: number
    cost_price: number
    recovery_price: number
    level: number
    probability: number
    goods_type?: number
    is_presale?: number
  }>,
  opts: { includeCost: boolean },
): LevelPrizeGroup[] {
  const data = new Map<number, LevelPrizeGroup>()
  for (const lv of levels) {
    data.set(lv.level_key, {
      level_key: lv.level_key,
      level_name: lv.level_name,
      probability: 0,
      prize_list: [],
    })
  }
  for (const prize of prizes) {
    const group = data.get(prize.level)
    if (!group) continue
    const pct = intToPercentage(prize.probability)
    group.probability = Number((group.probability + pct).toFixed(3))
    const item: LevelPrizeGroup['prize_list'][number] = {
      goods_id: prize.goods_id,
      name: prize.name,
      cover_pic: prize.cover_pic,
      price: prize.price,
      level: prize.level,
      probability: pct,
      goods_type: prize.goods_type,
      is_presale: prize.is_presale,
    }
    if (opts.includeCost) {
      item.cost_price = prize.cost_price
      item.recovery_price = prize.recovery_price
    }
    group.prize_list.push(item)
  }
  return [...data.values()]
}

// GET /goods/goodsBoxDetail — 对齐 GoodsService::getLevelPrizeList
export async function getGoodsBoxLevelPrizeList(goodsId: number): Promise<LevelPrizeGroup[]> {
  const [goods] = await db
    .select({ goodsId: mhGoods.goodsId, goodsType: mhGoods.goodsType })
    .from(mhGoods)
    .where(eq(mhGoods.goodsId, goodsId))
    .limit(1)
  if (!goods || Number(goods.goodsType) !== GOODS_TYPE_BOX) {
    throw new PrizeBagUnboxError('商品未上架')
  }

  const levels = await getLevelsByKey(BOUTIQUE_KEY_BOUNDLESS)
  const rows = await db
    .select({
      goods_id: mhGoodsBoxPrize.goodsId,
      level: mhGoodsBoxPrize.level,
      probability: mhGoodsBoxPrize.probability,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      is_presale: mhGoods.isPresale,
    })
    .from(mhGoodsBoxPrize)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhGoodsBoxPrize.goodsId))
    .where(and(
      eq(mhGoodsBoxPrize.goodsBoxId, goodsId),
      eq(mhGoodsBoxPrize.status, STATUS_NORMAL),
      eq(mhGoods.status, STATUS_NORMAL),
    ))
    .orderBy(desc(mhGoodsBoxPrize.goodsBoxPrizeId))

  const domain = await getSourceDomainName()
  const prizes = rows
    .map(r => ({
      goods_id: Number(r.goods_id),
      name: r.name ?? '',
      cover_pic: getFullPath(r.cover_pic ?? '', domain),
      price: fenToYuan(Number(r.price ?? 0)),
      cost_price: fenToYuan(Number(r.cost_price ?? 0)),
      recovery_price: fenToYuan(Number(r.recovery_price ?? 0)),
      level: Number(r.level ?? 0),
      probability: Number(r.probability ?? 0),
      is_presale: Number(r.is_presale ?? 0),
    }))
    .sort((a, b) => b.price - a.price) // 对齐 array_multisort price DESC

  return buildLevelGroups(levels, prizes, { includeCost: false })
}

// GET /casing/boxDetail — 对齐 CasingService::getCasingBoxLevelPrizeList
export async function getCasingBoxLevelPrizeList(casingBoxId: number): Promise<LevelPrizeGroup[]> {
  const [box] = await db
    .select({ id: mhCasingBox.casingBoxId })
    .from(mhCasingBox)
    .where(eq(mhCasingBox.casingBoxId, casingBoxId))
    .limit(1)
  if (!box) throw new PrizeBagUnboxError('小箱子未上架')

  const levels = await getLevelsByKey(BOUTIQUE_KEY_CASING)
  const rows = await db
    .select({
      goods_id: mhCasingBoxPrize.goodsId,
      level: mhCasingBoxPrize.level,
      probability: mhCasingBoxPrize.probability,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      price: mhGoods.price,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      goods_type: mhGoods.goodsType,
      is_presale: mhGoods.isPresale,
    })
    .from(mhCasingBoxPrize)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhCasingBoxPrize.goodsId))
    .where(eq(mhCasingBoxPrize.casingBoxId, casingBoxId))
    .orderBy(desc(mhGoods.price), asc(mhCasingBoxPrize.probability), desc(mhCasingBoxPrize.casingBoxPrizeId))

  const domain = await getSourceDomainName()
  const prizes = rows.map(r => ({
    goods_id: Number(r.goods_id),
    name: r.name ?? '',
    cover_pic: getFullPath(r.cover_pic ?? '', domain),
    price: fenToYuan(Number(r.price ?? 0)),
    cost_price: fenToYuan(Number(r.cost_price ?? 0)),
    recovery_price: fenToYuan(Number(r.recovery_price ?? 0)),
    level: Number(r.level ?? 0),
    probability: Number(r.probability ?? 0),
    goods_type: Number(r.goods_type ?? 0),
    is_presale: Number(r.is_presale ?? 0),
  }))

  return buildLevelGroups(levels, prizes, { includeCost: true })
}

async function openRecordExists(
  tx: Tx,
  args: { uid: number, extendId: number, mainOrderId: number, sourceId: number, goodsBoxId: number },
) {
  const [row] = await tx
    .select({ id: mhUserOpenGoodsBoxRecords.openGoodsBoxRecordsId })
    .from(mhUserOpenGoodsBoxRecords)
    .where(and(
      eq(mhUserOpenGoodsBoxRecords.uid, args.uid),
      eq(mhUserOpenGoodsBoxRecords.extendId, args.extendId),
      eq(mhUserOpenGoodsBoxRecords.mainOrderId, args.mainOrderId),
      eq(mhUserOpenGoodsBoxRecords.sourceId, args.sourceId),
      eq(mhUserOpenGoodsBoxRecords.goodsBoxId, args.goodsBoxId),
    ))
    .limit(1)
  return !!row
}

// 对齐 UnboxNotification::getExtendId（缺表来源返回 0）
async function getExtendId(
  tx: Tx,
  sourceId: number,
  mainOrderId: number,
  goodsId: number,
  uid: number,
  customData: string | null,
): Promise<number> {
  let extendId = 0
  let sonOrderIds: number[] = []

  switch (sourceId) {
    case SOURCE_BOUNDLESS: {
      const rows = await tx
        .select({ id: mhBoundlessOrder.boundlessOrderId })
        .from(mhBoundlessOrder)
        .where(and(
          eq(mhBoundlessOrder.uid, uid),
          eq(mhBoundlessOrder.orderId, mainOrderId),
          eq(mhBoundlessOrder.goodsId, goodsId),
        ))
      sonOrderIds = rows.map(r => Number(r.id))
      break
    }
    case SOURCE_LIMITED: {
      const rows = await tx
        .select({ id: mhLimitedOrder.limitedOrderId })
        .from(mhLimitedOrder)
        .where(and(
          eq(mhLimitedOrder.uid, uid),
          eq(mhLimitedOrder.orderId, mainOrderId),
          eq(mhLimitedOrder.goodsId, goodsId),
        ))
      sonOrderIds = rows.map(r => Number(r.id))
      break
    }
    case SOURCE_DIY: {
      const rows = await tx
        .select({ id: mhDiyOrder.diyOrderId })
        .from(mhDiyOrder)
        .where(and(
          eq(mhDiyOrder.uid, uid),
          eq(mhDiyOrder.orderId, mainOrderId),
          eq(mhDiyOrder.goodsId, goodsId),
        ))
      sonOrderIds = rows.map(r => Number(r.id))
      break
    }
    case SOURCE_STAGES: {
      const rows = await tx
        .select({ id: mhStagesOrder.stagesOrderId })
        .from(mhStagesOrder)
        .where(and(
          eq(mhStagesOrder.uid, uid),
          eq(mhStagesOrder.orderId, mainOrderId),
          eq(mhStagesOrder.goodsId, goodsId),
        ))
      sonOrderIds = rows.map(r => Number(r.id))
      break
    }
    case SOURCE_CASING: {
      const rows = await tx
        .select({ id: mhCasingOrder.casingOrderId })
        .from(mhCasingOrder)
        .where(and(
          eq(mhCasingOrder.uid, uid),
          eq(mhCasingOrder.orderId, mainOrderId),
          eq(mhCasingOrder.goodsId, goodsId),
          eq(mhCasingOrder.attrType, ATTR_TYPE_GOODS),
        ))
      sonOrderIds = rows.map(r => Number(r.id))
      break
    }
    case SOURCE_KING: {
      const rows = await tx
        .select({ id: mhKingOrder.kingOrderId })
        .from(mhKingOrder)
        .where(and(
          eq(mhKingOrder.uid, uid),
          eq(mhKingOrder.orderId, mainOrderId),
          eq(mhKingOrder.goodsId, goodsId),
        ))
      sonOrderIds = rows.map(r => Number(r.id))
      break
    }
    case SOURCE_TOUCH: {
      const rows = await tx
        .select({ id: mhTouchOrder.touchOrderId })
        .from(mhTouchOrder)
        .where(and(
          eq(mhTouchOrder.uid, uid),
          eq(mhTouchOrder.orderId, mainOrderId),
          eq(mhTouchOrder.goodsId, goodsId),
        ))
      sonOrderIds = rows.map(r => Number(r.id))
      break
    }
    case SOURCE_VIP_LEVEL: {
      const [row] = await tx
        .select({ id: mhTaskRewardReceiveLog.taskReceiveLogId })
        .from(mhTaskRewardReceiveLog)
        .where(and(
          eq(mhTaskRewardReceiveLog.uid, uid),
          eq(mhTaskRewardReceiveLog.sourceId, SOURCE_ID_VIP),
          eq(mhTaskRewardReceiveLog.rewardType, REWARD_TYPE_GOODS),
          eq(mhTaskRewardReceiveLog.rewardValue, goodsId),
        ))
        .limit(1)
      return Number(row?.id ?? 0)
    }
    case SOURCE_GAME: {
      if (mainOrderId) {
        const rows = await tx
          .select({ id: mhBoundlessOrder.boundlessOrderId })
          .from(mhBoundlessOrder)
          .where(and(
            eq(mhBoundlessOrder.uid, uid),
            eq(mhBoundlessOrder.orderId, mainOrderId),
            eq(mhBoundlessOrder.goodsId, goodsId),
          ))
        sonOrderIds = rows.map(r => Number(r.id))
      }
      else if (customData) {
        try {
          const parsed = JSON.parse(customData) as { monopoly_log_id?: number }
          return Number(parsed.monopoly_log_id ?? 0)
        }
        catch {
          return 0
        }
      }
      break
    }
    case SOURCE_GOLDENKEY:
    case SOURCE_BOX_ACTIVITY:
    case SOURCE_GUARANTEE:
      // 对应表尚未迁 schema，对齐「查不到则 extend_id=0」
      return 0
    default:
      return 0
  }

  for (const sonId of sonOrderIds) {
    if (!sonId) continue
    extendId = sonId
    const exists = await openRecordExists(tx, {
      uid,
      extendId,
      mainOrderId,
      sourceId,
      goodsBoxId: goodsId,
    })
    if (!exists) break
  }
  return extendId
}

// POST /prizeBag/unbox — 箱中箱嵌套箱拆箱（action_status=5）
export async function unboxCasingBox(uid: number, casingBoxId: number, num: number): Promise<OpenPrizeItem[]> {
  if (!Number.isInteger(casingBoxId) || casingBoxId < 1) throw new PrizeBagUnboxError('參數錯誤')
  if (!Number.isInteger(num) || num < 1) throw new PrizeBagUnboxError('數量參數錯誤')

  const levels = await getLevelsByKey(BOUTIQUE_KEY_CASING)
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))

  return withUserLock(uid, async () => {
    const now = getHongKongNow()
    const domain = await getSourceDomainName()

    return db.transaction(async (tx) => {
      // PG 禁止 LEFT JOIN 可空侧 FOR UPDATE：先锁 casing_order，再查奖池等级
      const orders = await tx
        .select({
          casingOrderId: mhCasingOrder.casingOrderId,
          prizeBagId: mhCasingOrder.prizeBagId,
          casingBoxPrizeId: mhCasingOrder.casingBoxPrizeId,
        })
        .from(mhCasingOrder)
        .where(and(
          eq(mhCasingOrder.uid, uid),
          eq(mhCasingOrder.attrType, ATTR_TYPE_BOX),
          eq(mhCasingOrder.attrValue, casingBoxId),
          eq(mhCasingOrder.isUnbox, IS_UNBOX_NO),
        ))
        .limit(num)
        .for('update')

      if (orders.length !== num) throw new PrizeBagUnboxError('數量不足')

      const data: OpenPrizeItem[] = []
      const goodsIds: number[] = []

      for (const order of orders) {
        let level = 0
        if (order.casingBoxPrizeId) {
          const [bp] = await tx
            .select({ level: mhCasingBoxPrize.level })
            .from(mhCasingBoxPrize)
            .where(eq(mhCasingBoxPrize.casingBoxPrizeId, order.casingBoxPrizeId))
            .limit(1)
          level = Number(bp?.level ?? 0)
        }

        const [bag] = await tx
          .select({
            prizeBagId: mhPrizeBag.prizeBagId,
            goodsId: mhPrizeBag.goodsId,
          })
          .from(mhPrizeBag)
          .where(and(
            eq(mhPrizeBag.prizeBagId, order.prizeBagId),
            eq(mhPrizeBag.uid, uid),
            eq(mhPrizeBag.actionStatus, ACTION_STATUS_UNBOX),
          ))
          .limit(1)
          .for('update')
        if (!bag) throw new PrizeBagUnboxError('賞袋賞品不存在')

        const [goodsRow] = await tx
          .select({
            name: mhGoods.name,
            coverPic: mhGoods.coverPic,
            price: mhGoods.price,
            recoveryPrice: mhGoods.recoveryPrice,
          })
          .from(mhGoods)
          .where(eq(mhGoods.goodsId, bag.goodsId))
          .limit(1)

        const [orderUp] = await tx
          .update(mhCasingOrder)
          .set({ isUnbox: IS_UNBOX_YES, updateTime: now })
          .where(eq(mhCasingOrder.casingOrderId, order.casingOrderId))
          .returning({ id: mhCasingOrder.casingOrderId })
        if (!orderUp) throw new PrizeBagUnboxError('訂單更新失敗')

        const [bagUp] = await tx
          .update(mhPrizeBag)
          .set({ actionStatus: ACTION_STATUS_NORMAL, actionTime: now })
          .where(eq(mhPrizeBag.prizeBagId, bag.prizeBagId))
          .returning({ id: mhPrizeBag.prizeBagId })
        if (!bagUp) throw new PrizeBagUnboxError('賞袋更新失敗')

        goodsIds.push(Number(bag.goodsId))
        data.push({
          name: goodsRow?.name ?? '',
          cover_pic: getFullPath(goodsRow?.coverPic ?? '', domain),
          price: fenToYuan(Number(goodsRow?.price ?? 0)),
          recovery_price: fenToYuan(Number(goodsRow?.recoveryPrice ?? 0)),
          level,
          level_name: levelMap.get(level) ?? '未知',
          cost_price: 0,
          animation_url: '',
        })
      }

      await addUserExhibitionLightupRecords(tx, [...new Set(goodsIds)], uid)
      return data
    })
  })
}

// POST /prizeBag/lottery — 盲盒商品抽赏（action_status=7）
export async function lotteryGoodsBox(uid: number, goodsId: number, num: number): Promise<OpenPrizeItem[]> {
  if (!Number.isInteger(goodsId) || goodsId < 1) throw new PrizeBagUnboxError('參數錯誤')
  if (!Number.isInteger(num) || num < 1) throw new PrizeBagUnboxError('數量參數錯誤')

  const [goods] = await db
    .select({ goodsId: mhGoods.goodsId, goodsType: mhGoods.goodsType })
    .from(mhGoods)
    .where(eq(mhGoods.goodsId, goodsId))
    .limit(1)
  if (!goods || Number(goods.goodsType) !== GOODS_TYPE_BOX) {
    throw new PrizeBagUnboxError('商品類型錯誤')
  }

  const levels = await getLevelsByKey(BOUTIQUE_KEY_BOUNDLESS)
  const levelMap = new Map(levels.map(l => [l.level_key, l.level_name]))

  return withUserLock(uid, async () => {
    const now = getHongKongNow()
    const domain = await getSourceDomainName()

    return db.transaction(async (tx) => {
      const bagRows = await tx
        .select({
          prizeBagId: mhPrizeBag.prizeBagId,
          orderId: mhPrizeBag.orderId,
          sourceId: mhPrizeBag.sourceId,
          customData: mhPrizeBag.customData,
        })
        .from(mhPrizeBag)
        .where(and(
          eq(mhPrizeBag.uid, uid),
          eq(mhPrizeBag.goodsId, goodsId),
          eq(mhPrizeBag.actionStatus, ACTION_STATUS_GOODSBOX),
        ))
        .limit(num)
        .for('update')
      if (bagRows.length !== num) throw new PrizeBagUnboxError('數量不足')

      // 对齐 GoodsBoxPrizeModel::getGoodsBoxPrizeAll
      const poolRows = await tx.execute(sql`
        SELECT gbp.goods_id, gbp.level, gbp.probability,
               g.price, g.cost_price, g.recovery_price
        FROM mh_goods_box_prize AS gbp
        LEFT JOIN mh_goods AS g ON gbp.goods_id = g.goods_id
        LEFT JOIN mh_goods AS gb ON gbp.goods_box_id = gb.goods_id
        WHERE gbp.goods_box_id = ${goodsId}
          AND gb.goods_type = ${GOODS_TYPE_BOX}
          AND gbp.status = ${STATUS_NORMAL}
        ORDER BY g.price DESC, gbp.goods_box_prize_id ASC
      `)
      const prizePool = (poolRows.rows as Array<{
        goods_id: number
        level: number
        probability: number
        price: number
        cost_price: number
        recovery_price: number
      }>).map(r => ({
        goods_id: Number(r.goods_id),
        level: Number(r.level ?? 0),
        probability: Number(r.probability ?? 0),
        price: Number(r.price ?? 0),
        cost_price: Number(r.cost_price ?? 0),
        recovery_price: Number(r.recovery_price ?? 0),
      }))
      if (!prizePool.length) throw new PrizeBagUnboxError('未找到賞品')

      const drawn = drawWithoutStock(prizePool, num)
      if (drawn.length !== bagRows.length) throw new PrizeBagUnboxError('盲盒賞品數量不足')

      const playGoodsIds: number[] = []
      const openedGoodsIds: number[] = []

      for (let i = 0; i < bagRows.length; i++) {
        const bag = bagRows[i]!
        const prize = drawn[i]!
        const [updated] = await tx
          .update(mhPrizeBag)
          .set({
            goodsId: prize.goods_id,
            price: prize.price,
            costPrice: prize.cost_price,
            recoveryPrice: prize.recovery_price,
            actionStatus: ACTION_STATUS_NORMAL,
            actionTime: now,
          })
          .where(and(
            eq(mhPrizeBag.prizeBagId, bag.prizeBagId),
            eq(mhPrizeBag.uid, uid),
            eq(mhPrizeBag.goodsId, goodsId),
            eq(mhPrizeBag.actionStatus, ACTION_STATUS_GOODSBOX),
          ))
          .returning({ id: mhPrizeBag.prizeBagId })
        if (!updated) throw new PrizeBagUnboxError('賞袋更新失敗')

        const mainOrderId = Number(bag.orderId ?? 0)
        const sourceId = Number(bag.sourceId ?? 0)
        const extendId = await getExtendId(tx, sourceId, mainOrderId, goodsId, uid, bag.customData ?? null)

        await tx.insert(mhUserOpenGoodsBoxRecords).values({
          uid,
          prizeBagId: bag.prizeBagId,
          mainOrderId,
          extendId,
          sourceId,
          goodsBoxId: goodsId,
          goodsId: prize.goods_id,
          openType: OPEN_TYPE_MANUAL,
          customData: bag.customData ?? null,
          createTime: now,
        })

        if (PLAY_SOURCES_FOR_EXHIBITION.includes(sourceId)) {
          playGoodsIds.push(prize.goods_id)
        }
        openedGoodsIds.push(prize.goods_id)

        // 徽章异步：本批可选跳过，与计划一致
        void bag.prizeBagId
      }

      if (playGoodsIds.length) {
        await addUserExhibitionLightupRecords(tx, [...new Set(playGoodsIds)], uid)
      }

      // 对齐旧 lottery 返回：按更新后 bag 的 goods_id 查盒子奖池等级（相同商品不合并）
      const data: OpenPrizeItem[] = []
      for (const prizeGoodsId of openedGoodsIds) {
        const [row] = await tx
          .select({
            name: mhGoods.name,
            coverPic: mhGoods.coverPic,
            level: mhGoodsBoxPrize.level,
          })
          .from(mhGoodsBoxPrize)
          .leftJoin(mhGoods, eq(mhGoods.goodsId, mhGoodsBoxPrize.goodsId))
          .where(and(
            eq(mhGoodsBoxPrize.goodsBoxId, goodsId),
            eq(mhGoods.goodsId, prizeGoodsId),
            eq(mhGoodsBoxPrize.status, STATUS_NORMAL),
          ))
          .limit(1)
        const level = Number(row?.level ?? 0)
        data.push({
          name: row?.name ?? '',
          cover_pic: getFullPath(row?.coverPic ?? '', domain),
          level,
          level_name: levelMap.get(level) ?? '未知',
          price: 0,
          cost_price: 0,
          recovery_price: 0,
          animation_url: '',
        })
      }
      return data
    })
  })
}
