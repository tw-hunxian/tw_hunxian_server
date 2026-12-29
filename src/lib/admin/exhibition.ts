import { and, count, desc, eq, inArray, like, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhExhibition,
  mhExhibitionGoods,
  mhExhibitionReward,
  mhGoods,
  mhUser,
  mhUserExhibitionLightupRecords,
  mhUserExhibitionRewardReceiveRecords,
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
const LIGHT_UP_YES = 0 // 已点亮
const PLAY_TYPE_MH_EXHIBITION = 17 // GoodsModel::GOODS_USE_AREA_EXHIBITION

export class ExhibitionAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ExhibitionAdminError'
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export type ExhibitionRewardInput = {
  reward_type: number
  reward_value: number | string
  num: number
}

export type ExhibitionWriteParams = {
  exhibition_id?: number
  name: string
  weigh: number
  start_date: string
  end_date: string
  img: string
  goods_ids: number[]
  reward_list: ExhibitionRewardInput[]
}

// PHP `$a + $b` 按数字键并集：左侧同键优先，右侧仅追加更长键
function phpArrayUnion(a: number[], b: number[]): number[] {
  const result = [...a]
  for (let i = 0; i < b.length; i++) {
    if (i >= result.length) result.push(b[i]!)
  }
  return result
}

function rewardValueToStore(rewardType: number, value: number | string): number {
  if ([REWARD_TYPE_INTEGRAL, REWARD_TYPE_POINTS, REWARD_TYPE_BOX_COIN].includes(rewardType)) {
    return yuanToFen(value)
  }
  return Number(value)
}

async function checkExhibitionGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hitGoods] = await tx
    .select({ id: mhExhibitionGoods.exhibitionGoodsId })
    .from(mhExhibitionGoods)
    .where(and(
      eq(mhExhibitionGoods.goodsId, goodsId),
      eq(mhExhibitionGoods.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (hitGoods) return true
  const [hitReward] = await tx
    .select({ id: mhExhibitionReward.exhibitionRewardId })
    .from(mhExhibitionReward)
    .where(and(
      eq(mhExhibitionReward.rewardType, REWARD_TYPE_GOODS),
      eq(mhExhibitionReward.rewardValue, goodsId),
      eq(mhExhibitionReward.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hitReward
}

// 对齐 GoodsModel::updatePlayType（mh_exhibition = 17）
async function updatePlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_EXHIBITION)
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
        const stillUsed = await checkExhibitionGoodsStillUsed(tx, goodsData.goodsId)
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

// 对齐 ExhibitionModel::getList
export async function getExhibitionList(params: {
  page: number
  limit: number
  name?: string
  goods_name?: string
  start_date?: string
  end_date?: string
}) {
  const page = params.page > 0 ? params.page : 1
  const limit = params.limit > 0 ? params.limit : 20
  const name = (params.name ?? '').trim()
  const goodsName = (params.goods_name ?? '').trim()
  const startDate = (params.start_date ?? '').trim()
  const endDate = (params.end_date ?? '').trim()

  const whereParts: SQL[] = [eq(mhExhibition.status, STATUS_NORMAL)]
  if (name) whereParts.push(like(mhExhibition.name, `%${name}%`))
  if (goodsName) {
    // 对齐 whereIn exhibition_id 子查询（展馆商品名模糊）
    whereParts.push(sql`${mhExhibition.exhibitionId} IN (
      SELECT meg.exhibition_id
      FROM mh_exhibition_goods AS meg
      LEFT JOIN mh_goods AS mg ON mg.goods_id = meg.goods_id
      WHERE meg.status = ${STATUS_NORMAL}
        AND mg.name LIKE ${`%${goodsName}%`}
      GROUP BY meg.exhibition_id
    )`)
  }
  if (startDate) whereParts.push(dbTimestampLte(mhExhibition.startDate, startDate))
  if (endDate) whereParts.push(dbTimestampGte(mhExhibition.endDate, endDate))

  const where = and(...whereParts)
  const [totalRow] = await db.select({ total: count() }).from(mhExhibition).where(where)
  const total = Number(totalRow?.total ?? 0)
  const rows = await db
    .select({
      exhibitionId: mhExhibition.exhibitionId,
      name: mhExhibition.name,
      weigh: mhExhibition.weigh,
      startDate: mhExhibition.startDate,
      endDate: mhExhibition.endDate,
      img: mhExhibition.img,
      createTime: mhExhibition.createTime,
    })
    .from(mhExhibition)
    .where(where)
    .orderBy(desc(mhExhibition.weigh), desc(mhExhibition.exhibitionId))
    .offset((page - 1) * limit)
    .limit(limit)

  return {
    total,
    page,
    limit,
    list: rows.map((r) => ({
      exhibition_id: r.exhibitionId,
      name: r.name,
      weigh: r.weigh,
      start_date: r.startDate ? formatTs(r.startDate) : null,
      end_date: r.endDate ? formatTs(r.endDate) : null,
      img: r.img,
      create_time: r.createTime ? formatTs(r.createTime) : null,
    })),
  }
}

async function getGoodsList(exhibitionId: number) {
  const rows = await db
    .select({
      goodsId: mhGoods.goodsId,
      name: mhGoods.name,
      coverPic: mhGoods.coverPic,
      price: mhGoods.price,
      costPrice: mhGoods.costPrice,
      recoveryPrice: mhGoods.recoveryPrice,
    })
    .from(mhExhibitionGoods)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhExhibitionGoods.goodsId))
    .where(and(
      eq(mhExhibitionGoods.exhibitionId, exhibitionId),
      eq(mhExhibitionGoods.status, STATUS_NORMAL),
    ))
  return rows.map((r) => ({
    goods_id: r.goodsId,
    name: r.name,
    cover_pic: r.coverPic,
    price: r.price,
    cost_price: r.costPrice,
    recovery_price: r.recoveryPrice,
  }))
}

async function getExhibitionReward(exhibitionId: number) {
  const reward = await db
    .select({
      rewardType: mhExhibitionReward.rewardType,
      rewardValue: mhExhibitionReward.rewardValue,
      num: mhExhibitionReward.num,
    })
    .from(mhExhibitionReward)
    .where(and(
      eq(mhExhibitionReward.exhibitionId, exhibitionId),
      eq(mhExhibitionReward.status, STATUS_NORMAL),
    ))

  const list: Record<string, unknown>[] = []
  for (const val of reward) {
    const item: Record<string, unknown> = {
      reward_type: val.rewardType,
      reward_value: val.rewardValue,
      num: val.num,
    }
    if (val.rewardType === REWARD_TYPE_GOODS) {
      const [goods] = await db
        .select()
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, Number(val.rewardValue)))
        .limit(1)
      if (!goods) throw new ExhibitionAdminError('失敗')
      item.goods_id = goods.goodsId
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
      if (!coupon) throw new ExhibitionAdminError('失敗')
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

// 对齐 ExhibitionController::getExhibitionDetail
export async function getExhibitionDetail(exhibitionId: number) {
  const [row] = await db
    .select()
    .from(mhExhibition)
    .where(and(
      eq(mhExhibition.exhibitionId, exhibitionId),
      eq(mhExhibition.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!row) throw new ExhibitionAdminError('數據不存在')

  return {
    exhibition_id: row.exhibitionId,
    name: row.name,
    weigh: row.weigh,
    start_date: row.startDate ? formatTs(row.startDate) : null,
    end_date: row.endDate ? formatTs(row.endDate) : null,
    img: row.img,
    status: row.status,
    create_time: row.createTime ? formatTs(row.createTime) : null,
    goods_list: await getGoodsList(exhibitionId),
    reward_list: await getExhibitionReward(exhibitionId),
  }
}

async function delExhibitionGoods(tx: Tx, exhibitionId: number, now: Date): Promise<number[]> {
  const goodsRows = await tx
    .select({ goodsId: mhExhibitionGoods.goodsId })
    .from(mhExhibitionGoods)
    .where(and(
      eq(mhExhibitionGoods.exhibitionId, exhibitionId),
      eq(mhExhibitionGoods.status, STATUS_NORMAL),
    ))
  const delGoodsIds = goodsRows.map((r) => Number(r.goodsId))

  // 对齐旧：update 影响 0 行则抛错
  const goodsUpdated = await tx
    .update(mhExhibitionGoods)
    .set({ status: STATUS_DELETE, updateTime: now })
    .where(and(
      eq(mhExhibitionGoods.exhibitionId, exhibitionId),
      eq(mhExhibitionGoods.status, STATUS_NORMAL),
    ))
    .returning({ id: mhExhibitionGoods.exhibitionGoodsId })
  if (!goodsUpdated.length) throw new Error('展馆商品删除失败')

  const rewardGoodsRows = await tx
    .select({ rewardValue: mhExhibitionReward.rewardValue })
    .from(mhExhibitionReward)
    .where(and(
      eq(mhExhibitionReward.exhibitionId, exhibitionId),
      eq(mhExhibitionReward.rewardType, REWARD_TYPE_GOODS),
      eq(mhExhibitionReward.status, STATUS_NORMAL),
    ))
  const delRewardGoodsIds = rewardGoodsRows.map((r) => Number(r.rewardValue))

  const rewardUpdated = await tx
    .update(mhExhibitionReward)
    .set({ status: STATUS_DELETE, updateTime: now })
    .where(and(
      eq(mhExhibitionReward.exhibitionId, exhibitionId),
      eq(mhExhibitionReward.status, STATUS_NORMAL),
    ))
    .returning({ id: mhExhibitionReward.exhibitionRewardId })
  if (!rewardUpdated.length) throw new Error('展馆赏品删除失败')

  return phpArrayUnion(delGoodsIds, delRewardGoodsIds)
}

async function addExhibitionData(
  tx: Tx,
  goodsIds: number[],
  rewardList: ExhibitionRewardInput[],
  exhibitionId: number,
  now: Date,
  isEdit = false,
) {
  let delGoodsIds: number[] = []
  if (isEdit) {
    delGoodsIds = await delExhibitionGoods(tx, exhibitionId, now)
    // 对齐 PHP：空数组为 falsy 时外层会 throw；此处 delExhibitionGoods 已保证非空或已抛
  }

  if (goodsIds.length) {
    await tx.insert(mhExhibitionGoods).values(
      goodsIds.map((goodsId) => ({
        exhibitionId,
        goodsId,
        status: STATUS_NORMAL,
        createTime: now,
      })),
    )
  }

  const addGoodsIds = [...goodsIds]
  if (rewardList.length) {
    await tx.insert(mhExhibitionReward).values(
      rewardList.map((val) => {
        const rewardType = Number(val.reward_type)
        if (rewardType === REWARD_TYPE_GOODS) addGoodsIds.push(Number(val.reward_value))
        return {
          exhibitionId,
          rewardType,
          rewardValue: rewardValueToStore(rewardType, val.reward_value),
          num: val.num ?? 1,
          status: STATUS_NORMAL,
          createTime: now,
        }
      }),
    )
  }

  await updatePlayType(tx, { addGoodsIds, delGoodsIds }, now)
  return true
}

// 对齐 ExhibitionService::add
export async function addExhibition(params: ExhibitionWriteParams): Promise<void> {
  const name = params.name.trim()
  const [exists] = await db
    .select({ id: mhExhibition.exhibitionId })
    .from(mhExhibition)
    .where(and(eq(mhExhibition.name, name), eq(mhExhibition.status, STATUS_NORMAL)))
    .limit(1)
  if (exists) throw new ExhibitionAdminError('展館名稱已存在')

  const now = getHongKongNow()
  const startDate = parseHongKongDatetimeLocal(params.start_date)
  const endDate = parseHongKongDatetimeLocal(params.end_date)
  try {
    await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(mhExhibition)
        .values({
          name,
          weigh: params.weigh ?? 0,
          startDate,
          endDate,
          img: params.img,
          status: STATUS_NORMAL,
          createTime: now,
        })
        .returning({ exhibitionId: mhExhibition.exhibitionId })
      if (!inserted) throw new Error('展馆保存失败')
      await addExhibitionData(tx, params.goods_ids, params.reward_list, inserted.exhibitionId, now)
    })
  } catch (e) {
    if (e instanceof ExhibitionAdminError) throw e
    console.error('[addExhibition]', e)
    throw new ExhibitionAdminError('失敗')
  }
}

// 对齐 ExhibitionService::edit
export async function updateExhibition(params: ExhibitionWriteParams): Promise<void> {
  const exhibitionId = Number(params.exhibition_id)
  const [exhibition] = await db
    .select()
    .from(mhExhibition)
    .where(eq(mhExhibition.exhibitionId, exhibitionId))
    .limit(1)
  if (!exhibition) throw new ExhibitionAdminError('數據不存在')

  const name = params.name.trim()
  const [dup] = await db
    .select({ id: mhExhibition.exhibitionId })
    .from(mhExhibition)
    .where(and(
      sql`${mhExhibition.exhibitionId} != ${exhibitionId}`,
      eq(mhExhibition.name, name),
      eq(mhExhibition.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (dup) throw new ExhibitionAdminError('展館名稱已存在')

  const now = getHongKongNow()
  const startDate = parseHongKongDatetimeLocal(params.start_date)
  const endDate = parseHongKongDatetimeLocal(params.end_date)
  try {
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(mhExhibition)
        .set({
          name,
          weigh: params.weigh ?? 0,
          startDate,
          endDate,
          img: params.img,
          updateTime: now,
        })
        .where(eq(mhExhibition.exhibitionId, exhibitionId))
        .returning({ id: mhExhibition.exhibitionId })
      if (!updated.length) throw new Error('展馆信息编辑失败')
      await addExhibitionData(tx, params.goods_ids, params.reward_list, exhibitionId, now, true)
    })
  } catch (e) {
    if (e instanceof ExhibitionAdminError) throw e
    console.error('[updateExhibition]', e)
    throw new ExhibitionAdminError('失敗')
  }
}

// 对齐 ExhibitionService::del
export async function deleteExhibition(exhibitionId: number): Promise<void> {
  const [exhibition] = await db
    .select()
    .from(mhExhibition)
    .where(eq(mhExhibition.exhibitionId, exhibitionId))
    .limit(1)
  if (!exhibition) throw new ExhibitionAdminError('數據不存在')
  if (exhibition.status === STATUS_DELETE) throw new ExhibitionAdminError('該數據已被刪除')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(mhExhibition)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhExhibition.exhibitionId, exhibitionId))
        .returning({ id: mhExhibition.exhibitionId })
      if (!updated.length) throw new Error('展馆删除失败')

      const delGoodsIds = await delExhibitionGoods(tx, exhibitionId, now)
      // 对齐 PHP：空数组 falsy 则失败（delExhibitionGoods 已保证有行）
      if (!delGoodsIds.length) throw new Error('展馆商品删除失败')
      await updatePlayType(tx, { addGoodsIds: [], delGoodsIds }, now)
    })
  } catch (e) {
    if (e instanceof ExhibitionAdminError) throw e
    console.error('[deleteExhibition]', e)
    throw new ExhibitionAdminError('失敗')
  }
}

async function exhibitionRewardReceiveHandle(list: Record<string, unknown>[]) {
  for (const val of list) {
    const rewardType = Number(val.reward_type)
    const rewardValue = Number(val.reward_value)
    if (rewardType === REWARD_TYPE_GOODS) {
      const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, rewardValue)).limit(1)
      if (!goods) throw new ExhibitionAdminError('失敗')
      val.name = goods.name
      val.cover_pic = goods.coverPic
      val.price = goods.price
      val.cost_price = goods.costPrice
      val.recovery_price = goods.recoveryPrice
      val.goods_type = goods.goodsType
    } else if (rewardType === REWARD_TYPE_COUPONS) {
      const [coupon] = await db.select().from(mhCoupon).where(eq(mhCoupon.couponId, rewardValue)).limit(1)
      if (!coupon) throw new ExhibitionAdminError('失敗')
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

// 对齐 UserExhibitionRewardReceiveRecordsModel::getList + handle
export async function getReceiveRecord(params: {
  exhibition_id: number
  page: number
  limit: number
  code?: string
  user_identity?: number // 默认 -1 不筛；>=0 才筛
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
  if (params.exhibition_id) whereParts.push(eq(mhUserExhibitionRewardReceiveRecords.exhibitionId, params.exhibition_id))
  if (startDate) whereParts.push(dbTimestampGte(mhUserExhibitionRewardReceiveRecords.createTime, startDate))
  if (endDate) whereParts.push(dbTimestampLte(mhUserExhibitionRewardReceiveRecords.createTime, endDate))
  if (code) whereParts.push(eq(mhUser.code, code))
  if (userIdentity >= 0) whereParts.push(eq(mhUser.userIdentity, userIdentity))

  const where = whereParts.length ? and(...whereParts) : undefined
  const base = db
    .select({
      code: mhUser.code,
      phone: mhUser.phone,
      nickname: mhUser.nickname,
      userExhibitionRewardId: mhUserExhibitionRewardReceiveRecords.userExhibitionRewardId,
      exhibitionId: mhUserExhibitionRewardReceiveRecords.exhibitionId,
      rewardType: mhUserExhibitionRewardReceiveRecords.rewardType,
      rewardValue: mhUserExhibitionRewardReceiveRecords.rewardValue,
      num: mhUserExhibitionRewardReceiveRecords.num,
      createTime: mhUserExhibitionRewardReceiveRecords.createTime,
    })
    .from(mhUserExhibitionRewardReceiveRecords)
    .leftJoin(mhUser, eq(mhUser.uid, mhUserExhibitionRewardReceiveRecords.uid))
    .$dynamic()

  const filtered = where ? base.where(where) : base
  const [totalRow] = await db
    .select({ total: count() })
    .from(mhUserExhibitionRewardReceiveRecords)
    .leftJoin(mhUser, eq(mhUser.uid, mhUserExhibitionRewardReceiveRecords.uid))
    .where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await filtered
    .orderBy(
      desc(mhUserExhibitionRewardReceiveRecords.createTime),
      desc(mhUserExhibitionRewardReceiveRecords.userExhibitionRewardId),
    )
    .offset((page - 1) * limit)
    .limit(limit)

  const list = await exhibitionRewardReceiveHandle(rows.map((r) => ({
    code: r.code,
    phone: r.phone,
    nickname: r.nickname,
    user_exhibition_reward_id: r.userExhibitionRewardId,
    exhibition_id: r.exhibitionId,
    reward_type: r.rewardType,
    reward_value: r.rewardValue,
    num: r.num,
    create_time: r.createTime ? formatTs(r.createTime) : null,
  })))

  return { total, page, limit, list }
}

async function getGoodsCount(exhibitionId: number): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(mhExhibitionGoods)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhExhibitionGoods.goodsId))
    .where(and(
      eq(mhExhibitionGoods.exhibitionId, exhibitionId),
      eq(mhExhibitionGoods.status, STATUS_NORMAL),
    ))
  return Number(row?.total ?? 0)
}

// 对齐 UserExhibitionLightupRecordsModel::getList
export async function getProgressList(params: {
  exhibition_id: number
  page: number
  limit: number
  code?: string
  // 对齐旧默认 ''：空串经 PHP >=0 会筛 user_identity=0
  user_identity?: number | ''
  start_date?: string
  end_date?: string
}) {
  const page = params.page > 0 ? params.page : 1
  const limit = params.limit > 0 ? params.limit : 10
  const code = (params.code ?? '').trim()
  const startDate = (params.start_date ?? '').trim()
  const endDate = (params.end_date ?? '').trim()
  // 未传或空串 → 0（旧 PHP '' >= 0 为真且 where identity=''→0）
  const userIdentityRaw = params.user_identity
  const userIdentity =
    userIdentityRaw === '' || userIdentityRaw == null ? 0 : Number(userIdentityRaw)

  const whereParts: SQL[] = [
    eq(mhUserExhibitionLightupRecords.exhibitionId, params.exhibition_id),
    eq(mhUserExhibitionLightupRecords.preLightup, LIGHT_UP_YES),
  ]
  if (startDate) whereParts.push(dbTimestampGte(mhUserExhibitionLightupRecords.createTime, startDate))
  if (endDate) whereParts.push(dbTimestampLte(mhUserExhibitionLightupRecords.createTime, endDate))
  if (code) whereParts.push(eq(mhUser.code, code))
  if (userIdentity >= 0) whereParts.push(eq(mhUser.userIdentity, userIdentity))

  const where = and(...whereParts)

  // 对齐旧：groupBy uid 后 count(get())
  const grouped = await db
    .select({
      uid: mhUser.uid,
      code: mhUser.code,
      phone: mhUser.phone,
      nickname: mhUser.nickname,
      exhibitionId: mhUserExhibitionLightupRecords.exhibitionId,
      maxId: sql<number>`max(${mhUserExhibitionLightupRecords.userExhibitionRecordsId})`.as('max_id'),
    })
    .from(mhUserExhibitionLightupRecords)
    .leftJoin(mhUser, eq(mhUser.uid, mhUserExhibitionLightupRecords.uid))
    .where(where)
    .groupBy(
      mhUser.uid,
      mhUser.code,
      mhUser.phone,
      mhUser.nickname,
      mhUserExhibitionLightupRecords.exhibitionId,
    )
    .orderBy(desc(sql`max(${mhUserExhibitionLightupRecords.userExhibitionRecordsId})`))

  const total = grouped.length
  const pageRows = grouped.slice((page - 1) * limit, page * limit)
  const exhibitionGoodsCount = await getGoodsCount(params.exhibition_id)

  const list = []
  for (const item of pageRows) {
    const [lightupRow] = await db
      .select({ total: count() })
      .from(mhUserExhibitionLightupRecords)
      .where(and(
        eq(mhUserExhibitionLightupRecords.exhibitionId, params.exhibition_id),
        eq(mhUserExhibitionLightupRecords.uid, Number(item.uid)),
        eq(mhUserExhibitionLightupRecords.preLightup, LIGHT_UP_YES),
      ))
    list.push({
      uid: item.uid,
      code: item.code,
      phone: item.phone,
      nickname: item.nickname,
      exhibition_id: item.exhibitionId,
      exhibition_goods_count: exhibitionGoodsCount,
      lightup_goods_count: Number(lightupRow?.total ?? 0),
    })
  }

  return { total, page, limit, list }
}

// 对齐 ExhibitionService::getExhibitionLightupRate
export async function getProgressDetail(exhibitionId: number, uid: number) {
  const goodsList = await getGoodsList(exhibitionId)
  if (!goodsList.length) return []

  const result = []
  for (const goods of goodsList) {
    const [lightup] = await db
      .select({
        userExhibitionRecordsId: mhUserExhibitionLightupRecords.userExhibitionRecordsId,
        preLightup: mhUserExhibitionLightupRecords.preLightup,
      })
      .from(mhUserExhibitionLightupRecords)
      .where(and(
        eq(mhUserExhibitionLightupRecords.uid, uid),
        eq(mhUserExhibitionLightupRecords.exhibitionId, exhibitionId),
        eq(mhUserExhibitionLightupRecords.goodsId, Number(goods.goods_id)),
      ))
      .limit(1)
    result.push({
      ...goods,
      lightup_rate: lightup && lightup.preLightup === LIGHT_UP_YES ? 1 : 0,
    })
  }
  return result
}
