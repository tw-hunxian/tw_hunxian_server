import { and, count, desc, eq, inArray, like, ne, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhCoupon,
  mhGoods,
  mhLimited,
  mhStages,
  mhUser,
  mhUserWishExhibitionRecords,
  mhUserWishExhibitionRewardReceiveRecords,
  mhUserWishExhibitionSelectGoodsRecords,
  mhWishExhibition,
  mhWishExhibitionBind,
  mhWishExhibitionReward,
  mhWishExhibitionSelectBoxLevel,
} from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import {
  dbTimestampGte,
  dbTimestampLte,
  getHongKongNow,
  parseHongKongDatetimeLocal,
} from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const REWARD_TYPE_GOODS = 1
const REWARD_TYPE_COUPONS = 2
const REWARD_TYPE_INTEGRAL = 3
const REWARD_TYPE_POINTS = 4
const REWARD_TYPE_BOX_COIN = 5
const PLAY_TYPE_BOUNDLESS = 1
const PLAY_TYPE_LIMITED = 2
const PLAY_TYPE_STAGES = 5
const LIGHT_UP_YES = 0
const PLAY_TYPE_MH_WISH_EXHIBITION = 18 // GoodsModel::GOODS_USE_AREA_WISH_EXHIBITION

export class WishExhibitionAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WishExhibitionAdminError'
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export type WishRewardInput = {
  reward_type: number
  reward_coin_type: number
  reward_value: number | string
  num: number
}

export type WishPlayInput = {
  play_type: number
  master_id: number
  level_list: number[]
}

export type WishExhibitionWriteParams = {
  wish_exhibition_id?: number
  name: string
  weigh: number
  start_date: string
  end_date: string
  goods_num: number
  every_day_create_num: number
  reward_list: WishRewardInput[]
  play_list: WishPlayInput[]
}

function rewardValueToStore(rewardType: number, value: number | string): string {
  if ([REWARD_TYPE_INTEGRAL, REWARD_TYPE_POINTS, REWARD_TYPE_BOX_COIN].includes(rewardType)) {
    return String(yuanToFen(value))
  }
  return String(value)
}

async function checkWishExhibitionGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhWishExhibitionReward.wishExhibitionRewardId })
    .from(mhWishExhibitionReward)
    .where(and(
      eq(mhWishExhibitionReward.rewardType, REWARD_TYPE_GOODS),
      eq(mhWishExhibitionReward.rewardValue, String(goodsId)),
      eq(mhWishExhibitionReward.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_wish_exhibition = 18）
async function updatePlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_WISH_EXHIBITION)
  const addIds = [...new Set((goodsIds.addGoodsIds ?? []).filter((id) => Number.isFinite(id) && id > 0))]
  const delIds = [...new Set((goodsIds.delGoodsIds ?? []).filter((id) => Number.isFinite(id) && id > 0))]
  if (!addIds.length && !delIds.length) return true

  if (delIds.length) {
    const delRows = await tx
      .select({ goodsId: mhGoods.goodsId, playType: mhGoods.playType })
      .from(mhGoods)
      .where(inArray(mhGoods.goodsId, delIds))
    for (const goodsData of delRows) {
      const goodsPlay = goodsData.playType ?? ''
      if (!goodsPlay) continue
      let arr = goodsPlay.split(',').filter(Boolean)
      if (arr.includes(playKey)) {
        const stillUsed = await checkWishExhibitionGoodsStillUsed(tx, goodsData.goodsId)
        if (!stillUsed) {
          arr = arr.filter((k) => k !== playKey)
          arr.sort((a, b) => Number(a) - Number(b))
        }
      }
      const nextPlay = arr.join(',')
      await tx
        .update(mhGoods)
        .set({ playType: nextPlay, isUsed: nextPlay ? 1 : 0, updateTime: now })
        .where(eq(mhGoods.goodsId, goodsData.goodsId))
    }
  }

  if (addIds.length) {
    const addRows = await tx
      .select({ goodsId: mhGoods.goodsId, playType: mhGoods.playType })
      .from(mhGoods)
      .where(inArray(mhGoods.goodsId, addIds))
    for (const goodsData of addRows) {
      const goodsPlay = goodsData.playType ?? ''
      const arr = goodsPlay ? goodsPlay.split(',').filter(Boolean) : []
      if (!arr.includes(playKey)) {
        arr.push(playKey)
        arr.sort((a, b) => Number(a) - Number(b))
      }
      await tx
        .update(mhGoods)
        .set({ playType: arr.join(','), isUsed: 1, updateTime: now })
        .where(eq(mhGoods.goodsId, goodsData.goodsId))
    }
  }
  return true
}

// 对齐 WishExhibitionBindModel::getIsExists
export async function getWishBindExists(
  masterId: number,
  playType: number,
  wishExhibitionId = 0,
): Promise<boolean> {
  const whereParts: SQL[] = [
    eq(mhWishExhibitionBind.masterId, masterId),
    eq(mhWishExhibitionBind.playType, playType),
    eq(mhWishExhibitionBind.status, STATUS_NORMAL),
    eq(mhWishExhibition.status, STATUS_NORMAL),
  ]
  if (wishExhibitionId > 0) {
    whereParts.push(ne(mhWishExhibitionBind.wishExhibitionId, wishExhibitionId))
  }
  const [hit] = await db
    .select({ id: mhWishExhibitionBind.wishExhibitionBindId })
    .from(mhWishExhibitionBind)
    .leftJoin(mhWishExhibition, eq(mhWishExhibition.wishExhibitionId, mhWishExhibitionBind.wishExhibitionId))
    .where(and(...whereParts))
    .limit(1)
  return !!hit
}

// 对齐 WishExhibitionModel::getList
export async function getWishExhibitionList(params: {
  page: number
  limit: number
  name?: string
  start_date?: string
  end_date?: string
}) {
  const page = params.page > 0 ? params.page : 1
  const limit = params.limit > 0 ? params.limit : 20
  const name = (params.name ?? '').trim()
  const startDate = (params.start_date ?? '').trim()
  const endDate = (params.end_date ?? '').trim()

  const whereParts: SQL[] = [eq(mhWishExhibition.status, STATUS_NORMAL)]
  if (name) whereParts.push(like(mhWishExhibition.name, `%${name}%`))
  if (startDate) whereParts.push(dbTimestampLte(mhWishExhibition.startDate, startDate))
  if (endDate) whereParts.push(dbTimestampGte(mhWishExhibition.endDate, endDate))

  const where = and(...whereParts)
  const [totalRow] = await db.select({ total: count() }).from(mhWishExhibition).where(where)
  const total = Number(totalRow?.total ?? 0)
  const rows = await db
    .select({
      wishExhibitionId: mhWishExhibition.wishExhibitionId,
      name: mhWishExhibition.name,
      weigh: mhWishExhibition.weigh,
      startDate: mhWishExhibition.startDate,
      endDate: mhWishExhibition.endDate,
      everyDayCreateNum: mhWishExhibition.everyDayCreateNum,
      goodsNum: mhWishExhibition.goodsNum,
      createTime: mhWishExhibition.createTime,
    })
    .from(mhWishExhibition)
    .where(where)
    .orderBy(desc(mhWishExhibition.weigh), desc(mhWishExhibition.wishExhibitionId))
    .offset((page - 1) * limit)
    .limit(limit)

  return {
    total,
    page,
    limit,
    list: rows.map((r) => ({
      wish_exhibition_id: r.wishExhibitionId,
      name: r.name,
      weigh: r.weigh,
      start_date: r.startDate ? formatTs(r.startDate) : null,
      end_date: r.endDate ? formatTs(r.endDate) : null,
      every_day_create_num: r.everyDayCreateNum,
      goods_num: r.goodsNum,
      create_time: r.createTime ? formatTs(r.createTime) : null,
    })),
  }
}

async function getWishExhibitionReward(wishExhibitionId: number) {
  const reward = await db
    .select({
      rewardType: mhWishExhibitionReward.rewardType,
      rewardCoinType: mhWishExhibitionReward.rewardCoinType,
      rewardValue: mhWishExhibitionReward.rewardValue,
      num: mhWishExhibitionReward.num,
    })
    .from(mhWishExhibitionReward)
    .where(and(
      eq(mhWishExhibitionReward.wishExhibitionId, wishExhibitionId),
      eq(mhWishExhibitionReward.status, STATUS_NORMAL),
    ))

  const list: Record<string, unknown>[] = []
  for (const val of reward) {
    const item: Record<string, unknown> = {
      reward_type: val.rewardType,
      reward_coin_type: val.rewardCoinType,
      reward_value: val.rewardValue,
      num: val.num,
    }
    if (val.rewardType === REWARD_TYPE_GOODS) {
      const [goods] = await db
        .select()
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, Number(val.rewardValue)))
        .limit(1)
      if (!goods) throw new WishExhibitionAdminError('失敗')
      item.name = goods.name
      item.cover_pic = goods.coverPic
      item.price = goods.price
      item.cost_price = goods.costPrice
      item.recovery_price = goods.recoveryPrice
      item.goods_type = goods.goodsType
    } else if (val.rewardType === REWARD_TYPE_COUPONS) {
      const [coupon] = await db
        .select()
        .from(mhCoupon)
        .where(eq(mhCoupon.couponId, Number(val.rewardValue)))
        .limit(1)
      if (!coupon) throw new WishExhibitionAdminError('失敗')
      item.name = coupon.name
      item.attr_type = coupon.attrType
      item.attr_value = coupon.attrValue
      item.min_price = coupon.minPrice
      item.expire_type = coupon.expireType
      item.expire_day = coupon.expireDay
    }
    list.push(item)
  }
  return list
}

// 对齐 WishExhibitionModel::getBindLevelList
async function getBindLevelList(wishExhibitionId: number) {
  const rows = await db
    .select({
      masterId: mhWishExhibitionBind.masterId,
      playType: mhWishExhibitionBind.playType,
      wishExhibitionId: mhWishExhibitionBind.wishExhibitionId,
      wishExhibitionBindId: mhWishExhibitionBind.wishExhibitionBindId,
      boxName: sql<string>`COALESCE(${mhBoundless.name}, ${mhLimited.name}, ${mhStages.name}, '')`.as('box_name'),
      boxCoverPic: sql<string>`COALESCE(${mhBoundless.coverPic}, ${mhLimited.coverPic}, ${mhStages.coverPic}, '')`.as('box_cover_pic'),
    })
    .from(mhWishExhibition)
    .leftJoin(mhWishExhibitionBind, eq(mhWishExhibitionBind.wishExhibitionId, mhWishExhibition.wishExhibitionId))
    .leftJoin(
      mhBoundless,
      and(
        eq(mhBoundless.boundlessId, mhWishExhibitionBind.masterId),
        eq(mhWishExhibitionBind.playType, PLAY_TYPE_BOUNDLESS),
      ),
    )
    .leftJoin(
      mhLimited,
      and(
        eq(mhLimited.limitedId, mhWishExhibitionBind.masterId),
        eq(mhWishExhibitionBind.playType, PLAY_TYPE_LIMITED),
      ),
    )
    .leftJoin(
      mhStages,
      and(
        eq(mhStages.stagesId, mhWishExhibitionBind.masterId),
        eq(mhWishExhibitionBind.playType, PLAY_TYPE_STAGES),
      ),
    )
    .where(and(
      eq(mhWishExhibition.status, STATUS_NORMAL),
      eq(mhWishExhibitionBind.status, STATUS_NORMAL),
      eq(mhWishExhibition.wishExhibitionId, wishExhibitionId),
    ))

  const list = []
  for (const item of rows) {
    const levels = await db
      .select({ level: mhWishExhibitionSelectBoxLevel.level })
      .from(mhWishExhibitionSelectBoxLevel)
      .where(and(
        eq(mhWishExhibitionSelectBoxLevel.status, STATUS_NORMAL),
        eq(mhWishExhibitionSelectBoxLevel.wishExhibitionId, Number(item.wishExhibitionId)),
        eq(mhWishExhibitionSelectBoxLevel.wishExhibitionBindId, Number(item.wishExhibitionBindId)),
      ))
    list.push({
      master_id: item.masterId,
      play_type: item.playType,
      wish_exhibition_id: item.wishExhibitionId,
      wish_exhibition_bind_id: item.wishExhibitionBindId,
      box_name: item.boxName,
      box_cover_pic: item.boxCoverPic,
      level_list: levels.map((l) => l.level),
    })
  }
  return list
}

export async function getWishExhibitionDetail(wishExhibitionId: number) {
  const [row] = await db
    .select()
    .from(mhWishExhibition)
    .where(and(
      eq(mhWishExhibition.wishExhibitionId, wishExhibitionId),
      eq(mhWishExhibition.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!row) throw new WishExhibitionAdminError('數據不存在')

  return {
    wish_exhibition_id: row.wishExhibitionId,
    name: row.name,
    weigh: row.weigh,
    start_date: row.startDate ? formatTs(row.startDate) : null,
    end_date: row.endDate ? formatTs(row.endDate) : null,
    every_day_create_num: row.everyDayCreateNum,
    goods_num: row.goodsNum,
    status: row.status,
    create_time: row.createTime ? formatTs(row.createTime) : null,
    play_list: await getBindLevelList(wishExhibitionId),
    reward_list: await getWishExhibitionReward(wishExhibitionId),
  }
}

async function delWishExhibitionGoods(tx: Tx, wishExhibitionId: number, now: Date): Promise<number[]> {
  const bindUpdated = await tx
    .update(mhWishExhibitionBind)
    .set({ status: STATUS_DELETE, updateTime: now })
    .where(and(
      eq(mhWishExhibitionBind.wishExhibitionId, wishExhibitionId),
      eq(mhWishExhibitionBind.status, STATUS_NORMAL),
    ))
    .returning({ id: mhWishExhibitionBind.wishExhibitionBindId })
  if (!bindUpdated.length) throw new Error('玩法删除失败')

  const levelUpdated = await tx
    .update(mhWishExhibitionSelectBoxLevel)
    .set({ status: STATUS_DELETE, updateTime: now })
    .where(and(
      eq(mhWishExhibitionSelectBoxLevel.wishExhibitionId, wishExhibitionId),
      eq(mhWishExhibitionSelectBoxLevel.status, STATUS_NORMAL),
    ))
    .returning({ id: mhWishExhibitionSelectBoxLevel.wishExhibitionSelectBoxLevelId })
  if (!levelUpdated.length) throw new Error('心愿展馆盒子等级删除失败')

  const rewardGoodsRows = await tx
    .select({ rewardValue: mhWishExhibitionReward.rewardValue })
    .from(mhWishExhibitionReward)
    .where(and(
      eq(mhWishExhibitionReward.wishExhibitionId, wishExhibitionId),
      eq(mhWishExhibitionReward.rewardType, REWARD_TYPE_GOODS),
      eq(mhWishExhibitionReward.status, STATUS_NORMAL),
    ))
  const delRewardGoodsIds = rewardGoodsRows.map((r) => Number(r.rewardValue))

  const rewardUpdated = await tx
    .update(mhWishExhibitionReward)
    .set({ status: STATUS_DELETE, updateTime: now })
    .where(and(
      eq(mhWishExhibitionReward.wishExhibitionId, wishExhibitionId),
      eq(mhWishExhibitionReward.status, STATUS_NORMAL),
    ))
    .returning({ id: mhWishExhibitionReward.wishExhibitionRewardId })
  if (!rewardUpdated.length) throw new Error('心愿展馆赏品删除失败')

  return delRewardGoodsIds
}

async function addWishExhibitionData(
  tx: Tx,
  params: WishExhibitionWriteParams,
  wishExhibitionId: number,
  now: Date,
  isEdit = false,
) {
  let delGoodsIds: number[] = []
  const addGoodsIds: number[] = []
  if (isEdit) {
    delGoodsIds = await delWishExhibitionGoods(tx, wishExhibitionId, now)
  }

  const levelData: {
    wishExhibitionId: number
    wishExhibitionBindId: number
    level: number
    createTime: Date
  }[] = []

  for (const play of params.play_list) {
    const [bind] = await tx
      .insert(mhWishExhibitionBind)
      .values({
        wishExhibitionId,
        masterId: Number(play.master_id),
        playType: Number(play.play_type),
        status: STATUS_NORMAL,
        createTime: now,
      })
      .returning({ wishExhibitionBindId: mhWishExhibitionBind.wishExhibitionBindId })
    if (!bind) throw new Error('心愿展馆商品信息保存失败')
    for (const level of play.level_list) {
      levelData.push({
        wishExhibitionId,
        wishExhibitionBindId: bind.wishExhibitionBindId,
        level: Number(level),
        createTime: now,
      })
    }
  }

  if (levelData.length) {
    await tx.insert(mhWishExhibitionSelectBoxLevel).values(
      levelData.map((l) => ({
        wishExhibitionId: l.wishExhibitionId,
        wishExhibitionBindId: l.wishExhibitionBindId,
        level: l.level,
        status: STATUS_NORMAL,
        createTime: l.createTime,
      })),
    )
  }

  if (params.reward_list.length) {
    await tx.insert(mhWishExhibitionReward).values(
      params.reward_list.map((reward) => {
        const rewardType = Number(reward.reward_type)
        if (rewardType === REWARD_TYPE_GOODS) addGoodsIds.push(Number(reward.reward_value))
        return {
          wishExhibitionId,
          rewardType,
          rewardCoinType: Number(reward.reward_coin_type),
          rewardValue: rewardValueToStore(rewardType, reward.reward_value),
          num: reward.num ?? 1,
          status: STATUS_NORMAL,
          createTime: now,
        }
      }),
    )
  }

  await updatePlayType(tx, { addGoodsIds, delGoodsIds }, now)
  return true
}

export async function addWishExhibition(params: WishExhibitionWriteParams): Promise<void> {
  for (const play of params.play_list) {
    if (await getWishBindExists(Number(play.master_id), Number(play.play_type))) {
      throw new WishExhibitionAdminError('玩法已在其他心願展館')
    }
  }

  const now = getHongKongNow()
  const startDate = parseHongKongDatetimeLocal(params.start_date)
  const endDate = parseHongKongDatetimeLocal(params.end_date)
  try {
    await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(mhWishExhibition)
        .values({
          name: params.name.trim(),
          weigh: params.weigh ?? 0,
          startDate,
          endDate,
          everyDayCreateNum: params.every_day_create_num,
          goodsNum: params.goods_num,
          status: STATUS_NORMAL,
          createTime: now,
        })
        .returning({ wishExhibitionId: mhWishExhibition.wishExhibitionId })
      if (!inserted) throw new Error('心愿展馆保存失败')
      await addWishExhibitionData(tx, params, inserted.wishExhibitionId, now)
    })
  } catch (e) {
    if (e instanceof WishExhibitionAdminError) throw e
    console.error('[addWishExhibition]', e)
    throw new WishExhibitionAdminError('失敗')
  }
}

export async function updateWishExhibition(params: WishExhibitionWriteParams): Promise<void> {
  const wishExhibitionId = Number(params.wish_exhibition_id)
  const [wishExhibition] = await db
    .select()
    .from(mhWishExhibition)
    .where(eq(mhWishExhibition.wishExhibitionId, wishExhibitionId))
    .limit(1)
  if (!wishExhibition) throw new WishExhibitionAdminError('數據不存在')

  for (const play of params.play_list) {
    if (await getWishBindExists(Number(play.master_id), Number(play.play_type), wishExhibitionId)) {
      throw new WishExhibitionAdminError('玩法已在其他心願展館')
    }
  }

  const now = getHongKongNow()
  const startDate = parseHongKongDatetimeLocal(params.start_date)
  const endDate = parseHongKongDatetimeLocal(params.end_date)
  try {
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(mhWishExhibition)
        .set({
          name: params.name.trim(),
          weigh: params.weigh ?? 0,
          startDate,
          endDate,
          everyDayCreateNum: params.every_day_create_num,
          goodsNum: params.goods_num,
          updateTime: now,
        })
        .where(eq(mhWishExhibition.wishExhibitionId, wishExhibitionId))
        .returning({ id: mhWishExhibition.wishExhibitionId })
      if (!updated.length) throw new Error('心愿展馆信息编辑失败')
      await addWishExhibitionData(tx, params, wishExhibitionId, now, true)
    })
  } catch (e) {
    if (e instanceof WishExhibitionAdminError) throw e
    console.error('[updateWishExhibition]', e)
    throw new WishExhibitionAdminError('失敗')
  }
}

export async function deleteWishExhibition(wishExhibitionId: number): Promise<void> {
  const [wishExhibition] = await db
    .select()
    .from(mhWishExhibition)
    .where(eq(mhWishExhibition.wishExhibitionId, wishExhibitionId))
    .limit(1)
  if (!wishExhibition) throw new WishExhibitionAdminError('數據不存在')
  if (wishExhibition.status === STATUS_DELETE) throw new WishExhibitionAdminError('該數據已被刪除')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(mhWishExhibition)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhWishExhibition.wishExhibitionId, wishExhibitionId))
        .returning({ id: mhWishExhibition.wishExhibitionId })
      if (!updated.length) throw new Error('心愿展馆删除失败')
      const delGoodsIds = await delWishExhibitionGoods(tx, wishExhibitionId, now)
      await updatePlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof WishExhibitionAdminError) throw e
    console.error('[deleteWishExhibition]', e)
    throw new WishExhibitionAdminError('失敗')
  }
}

async function wishExhibitionRewardReceiveHandle(list: Record<string, unknown>[]) {
  for (const val of list) {
    const rewardType = Number(val.reward_type)
    const rewardValue = Number(val.reward_value)
    if (rewardType === REWARD_TYPE_GOODS) {
      const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, rewardValue)).limit(1)
      if (!goods) throw new WishExhibitionAdminError('失敗')
      val.name = goods.name
      val.cover_pic = goods.coverPic
      val.price = goods.price
      val.cost_price = goods.costPrice
      val.recovery_price = goods.recoveryPrice
      val.goods_type = goods.goodsType
    } else if (rewardType === REWARD_TYPE_COUPONS) {
      const [coupon] = await db.select().from(mhCoupon).where(eq(mhCoupon.couponId, rewardValue)).limit(1)
      if (!coupon) throw new WishExhibitionAdminError('失敗')
      val.name = coupon.name
      val.attr_type = coupon.attrType
      val.attr_value = coupon.attrValue
      val.min_price = coupon.minPrice
      val.expire_type = coupon.expireType
      val.expire_day = coupon.expireDay
    }
  }
  return list
}

export async function getWishReceiveRecord(params: {
  wish_exhibition_id: number
  page: number
  limit: number
  code?: string
  user_identity?: number
  start_date?: string
  end_date?: string
}) {
  const page = params.page > 0 ? params.page : 1
  const limit = params.limit > 0 ? params.limit : 10
  const code = (params.code ?? '').trim()
  const userIdentity = params.user_identity ?? -1
  const startDate = (params.start_date ?? '').trim()
  const endDate = (params.end_date ?? '').trim()

  const whereParts: SQL[] = []
  if (params.wish_exhibition_id) {
    whereParts.push(eq(mhUserWishExhibitionRewardReceiveRecords.wishExhibitionId, params.wish_exhibition_id))
  }
  if (startDate) whereParts.push(dbTimestampGte(mhUserWishExhibitionRewardReceiveRecords.createTime, startDate))
  if (endDate) whereParts.push(dbTimestampLte(mhUserWishExhibitionRewardReceiveRecords.createTime, endDate))
  if (code) whereParts.push(eq(mhUser.code, code))
  if (userIdentity >= 0) whereParts.push(eq(mhUser.userIdentity, userIdentity))

  const where = whereParts.length ? and(...whereParts) : undefined
  const [totalRow] = await db
    .select({ total: count() })
    .from(mhUserWishExhibitionRewardReceiveRecords)
    .leftJoin(mhUser, eq(mhUser.uid, mhUserWishExhibitionRewardReceiveRecords.uid))
    .where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      code: mhUser.code,
      phone: mhUser.phone,
      nickname: mhUser.nickname,
      userWishExhibitionRewardId: mhUserWishExhibitionRewardReceiveRecords.userWishExhibitionRewardId,
      wishExhibitionId: mhUserWishExhibitionRewardReceiveRecords.wishExhibitionId,
      rewardType: mhUserWishExhibitionRewardReceiveRecords.rewardType,
      rewardCoinType: mhUserWishExhibitionRewardReceiveRecords.rewardCoinType,
      rewardValue: mhUserWishExhibitionRewardReceiveRecords.rewardValue,
      num: mhUserWishExhibitionRewardReceiveRecords.num,
      createTime: mhUserWishExhibitionRewardReceiveRecords.createTime,
    })
    .from(mhUserWishExhibitionRewardReceiveRecords)
    .leftJoin(mhUser, eq(mhUser.uid, mhUserWishExhibitionRewardReceiveRecords.uid))
    .where(where)
    .orderBy(desc(mhUserWishExhibitionRewardReceiveRecords.userWishExhibitionRewardId))
    .offset((page - 1) * limit)
    .limit(limit)

  const list = await wishExhibitionRewardReceiveHandle(rows.map((r) => ({
    code: r.code,
    phone: r.phone,
    nickname: r.nickname,
    user_wish_exhibition_reward_id: r.userWishExhibitionRewardId,
    wish_exhibition_id: r.wishExhibitionId,
    reward_type: r.rewardType,
    reward_coin_type: r.rewardCoinType,
    reward_value: r.rewardValue,
    num: r.num,
    create_time: r.createTime ? formatTs(r.createTime) : null,
  })))

  return { total, page, limit, list }
}

async function getSelectGoodsTotal(recordsId: number, status = -1): Promise<number> {
  const whereParts: SQL[] = [eq(mhUserWishExhibitionSelectGoodsRecords.userWishExhibitionRecordsId, recordsId)]
  if (status >= 0) whereParts.push(eq(mhUserWishExhibitionSelectGoodsRecords.status, status))
  const [row] = await db
    .select({ total: count() })
    .from(mhUserWishExhibitionSelectGoodsRecords)
    .where(and(...whereParts))
  return Number(row?.total ?? 0)
}

export async function getWishProgressList(params: {
  wish_exhibition_id: number
  page: number
  limit: number
  code?: string
  user_identity?: number | ''
  start_date?: string
  end_date?: string
  status?: number | ''
  goods_name?: string
}) {
  const page = params.page > 0 ? params.page : 1
  const limit = params.limit > 0 ? params.limit : 10
  const code = (params.code ?? '').trim()
  const goodsName = (params.goods_name ?? '').trim()
  const startDate = (params.start_date ?? '').trim()
  const endDate = (params.end_date ?? '').trim()
  // 对齐旧默认 ''：空串筛 user_identity=0 / status=0
  const userIdentity =
    params.user_identity === '' || params.user_identity == null ? 0 : Number(params.user_identity)
  const status =
    params.status === '' || params.status == null ? 0 : Number(params.status)

  const whereParts: SQL[] = [
    eq(mhUserWishExhibitionRecords.wishExhibitionId, params.wish_exhibition_id),
  ]
  if (startDate) whereParts.push(dbTimestampGte(mhUserWishExhibitionRecords.createTime, startDate))
  if (endDate) whereParts.push(dbTimestampLte(mhUserWishExhibitionRecords.createTime, endDate))
  if (code) whereParts.push(eq(mhUser.code, code))
  if (userIdentity >= 0) whereParts.push(eq(mhUser.userIdentity, userIdentity))
  if (status >= 0) whereParts.push(eq(mhUserWishExhibitionRecords.status, status))

  // goods_name 时 leftJoin 选品+商品
  if (goodsName) {
    whereParts.push(like(mhGoods.name, `%${goodsName}%`))
  }

  const where = and(...whereParts)

  const baseFrom = () => {
    let q = db
      .select({
        uid: mhUser.uid,
        code: mhUser.code,
        phone: mhUser.phone,
        nickname: mhUser.nickname,
        wishExhibitionId: mhUserWishExhibitionRecords.wishExhibitionId,
        userWishExhibitionRecordsId: mhUserWishExhibitionRecords.userWishExhibitionRecordsId,
      })
      .from(mhUserWishExhibitionRecords)
      .leftJoin(mhUser, eq(mhUser.uid, mhUserWishExhibitionRecords.uid))
      .$dynamic()
    if (goodsName) {
      q = q
        .leftJoin(
          mhUserWishExhibitionSelectGoodsRecords,
          eq(
            mhUserWishExhibitionSelectGoodsRecords.userWishExhibitionRecordsId,
            mhUserWishExhibitionRecords.userWishExhibitionRecordsId,
          ),
        )
        .leftJoin(mhGoods, eq(mhGoods.goodsId, mhUserWishExhibitionSelectGoodsRecords.goodsId))
    }
    return q.where(where)
  }

  const countQ = db
    .select({ total: count() })
    .from(mhUserWishExhibitionRecords)
    .leftJoin(mhUser, eq(mhUser.uid, mhUserWishExhibitionRecords.uid))
    .$dynamic()
  const countFiltered = goodsName
    ? countQ
      .leftJoin(
        mhUserWishExhibitionSelectGoodsRecords,
        eq(
          mhUserWishExhibitionSelectGoodsRecords.userWishExhibitionRecordsId,
          mhUserWishExhibitionRecords.userWishExhibitionRecordsId,
        ),
      )
      .leftJoin(mhGoods, eq(mhGoods.goodsId, mhUserWishExhibitionSelectGoodsRecords.goodsId))
      .where(where)
    : countQ.where(where)

  const [totalRow] = await countFiltered
  const total = Number(totalRow?.total ?? 0)

  const rows = await baseFrom()
    .orderBy(desc(mhUserWishExhibitionRecords.userWishExhibitionRecordsId))
    .offset((page - 1) * limit)
    .limit(limit)

  const list = []
  for (const record of rows) {
    const recordsId = Number(record.userWishExhibitionRecordsId)
    list.push({
      uid: record.uid,
      code: record.code,
      phone: record.phone,
      nickname: record.nickname,
      wish_exhibition_id: record.wishExhibitionId,
      user_wish_exhibition_records_id: recordsId,
      wish_exhibition_goods_count: await getSelectGoodsTotal(recordsId),
      lightup_goods_count: await getSelectGoodsTotal(recordsId, LIGHT_UP_YES),
    })
  }

  return { total, page, limit, list }
}

export async function getWishProgressDetail(recordsId: number) {
  const rows = await db
    .select({
      status: mhUserWishExhibitionSelectGoodsRecords.status,
      goodsId: mhGoods.goodsId,
      name: mhGoods.name,
      coverPic: mhGoods.coverPic,
      price: mhGoods.price,
      costPrice: mhGoods.costPrice,
      recoveryPrice: mhGoods.recoveryPrice,
    })
    .from(mhUserWishExhibitionSelectGoodsRecords)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhUserWishExhibitionSelectGoodsRecords.goodsId))
    .where(eq(mhUserWishExhibitionSelectGoodsRecords.userWishExhibitionRecordsId, recordsId))

  return rows.map((r) => ({
    status: r.status,
    goods_id: r.goodsId,
    name: r.name,
    cover_pic: r.coverPic,
    price: r.price,
    cost_price: r.costPrice,
    recovery_price: r.recoveryPrice,
  }))
}
