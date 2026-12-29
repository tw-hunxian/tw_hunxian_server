import { and, count, desc, eq, inArray, like, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhGoods,
  mhTask,
  mhTaskReward,
  mhTaskRewardReceiveLog,
  mhUser,
  mhVipLevelReward,
} from '@/db/schema'
import { getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const IS_RELEASE_HIDE = 0
const IS_RELEASE_SHOW = 1
const TASK_TYPE_WEEK = 2
const CONDITION_TYPE_CASH = 0
const CONDITION_TYPE_INTEGRAL_NUM = 3
const REWARD_TYPE_POINTS = 0
const REWARD_TYPE_GOODS = 1
const REWARD_TYPE_COUPONS = 2
const REWARD_TYPE_INTEGRAL = 3
const PLAY_TYPE_MH_VIP = 13 // GoodsModel::GOODS_USE_AREA_VIP — editTask 旧代码误用此值，保留
const PLAY_TYPE_MH_TASK = 14 // GoodsModel::GOODS_USE_AREA_TASK

export class TaskAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TaskAdminError'
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export type TaskRewardItem = {
  reward_type: number
  reward_value: number | string
  num: number
}

export type TaskWriteParams = {
  task_name: string
  icon: string
  task_category: number
  task_type: number
  condition_type: number
  condition_value: number | string
  box_type: number
  box_level: number
  introduce: string
  expand_id: number
  start_date: string | null
  end_date: string | null
  is_release: number
  reward_list: TaskRewardItem[]
}

function formatDate(v: unknown): string | null {
  if (v == null || v === '') return null
  if (typeof v === 'string') return v.slice(0, 10)
  if (v instanceof Date) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(v)
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
    return `${get('year')}-${get('month')}-${get('day')}`
  }
  return String(v)
}

function normalizeDateInput(raw: unknown): string | null {
  // PHP 默认 0 → MySQL 零日期；PG 存 null
  if (raw == null || raw === '' || raw === 0 || raw === '0') return null
  const s = String(raw).trim()
  if (!s || s.startsWith('0000-00-00')) return null
  return s.slice(0, 10)
}

function conditionValueToStore(conditionType: number, value: number | string): number {
  if (conditionType === CONDITION_TYPE_CASH || conditionType === CONDITION_TYPE_INTEGRAL_NUM) {
    return yuanToFen(value)
  }
  return Number(value)
}

function rewardValueToStore(rewardType: number, value: number | string): number {
  if (rewardType === REWARD_TYPE_POINTS || rewardType === REWARD_TYPE_INTEGRAL) {
    return yuanToFen(value)
  }
  return Number(value)
}

async function checkVipGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhVipLevelReward.vipLevelRewardId })
    .from(mhVipLevelReward)
    .where(and(
      eq(mhVipLevelReward.rewardType, REWARD_TYPE_GOODS),
      eq(mhVipLevelReward.rewardValue, goodsId),
      eq(mhVipLevelReward.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hit
}

async function checkTaskGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhTaskReward.taskRewardId })
    .from(mhTaskReward)
    .where(and(
      eq(mhTaskReward.rewardType, REWARD_TYPE_GOODS),
      eq(mhTaskReward.rewardValue, goodsId),
      eq(mhTaskReward.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType；playKey 由调用方传入（edit 旧逻辑用 VIP=13）
async function updatePlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  playType: number,
  now: Date,
) {
  const playKey = String(playType)
  const addIds = [...new Set((goodsIds.addGoodsIds ?? []).filter((id) => Number.isFinite(id) && id > 0))]
  const delIds = [...new Set((goodsIds.delGoodsIds ?? []).filter((id) => Number.isFinite(id) && id > 0))]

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
        // editTask 误传 VIP playType 时仍按 VIP 检查占用（与旧 PHP 一致）
        const stillUsed = playType === PLAY_TYPE_MH_VIP
          ? await checkVipGoodsStillUsed(tx, goodsData.goodsId)
          : await checkTaskGoodsStillUsed(tx, goodsData.goodsId)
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
}

export type TaskListParams = {
  page: number
  limit: number
  task_name: string
  task_category: number
  task_type: number
  is_release: number // -1 不过滤
  status: number // -1 不过滤
}

// 对齐 TaskModel::getList
export async function getTaskList(params: TaskListParams) {
  const { page, limit } = params
  const whereParts: SQL[] = []
  if (params.task_name) whereParts.push(like(mhTask.name, `%${params.task_name}%`))
  if (params.task_category) whereParts.push(eq(mhTask.taskCategory, params.task_category))
  if (params.task_type) whereParts.push(eq(mhTask.taskType, params.task_type))
  if (params.is_release >= 0) whereParts.push(eq(mhTask.isRelease, params.is_release))
  if (params.status >= 0) whereParts.push(eq(mhTask.status, params.status))
  const whereClause = whereParts.length ? and(...whereParts) : undefined

  const [countRow] = await db.select({ total: count() }).from(mhTask).where(whereClause)
  const rows = await db
    .select({
      taskId: mhTask.taskId,
      name: mhTask.name,
      icon: mhTask.icon,
      taskType: mhTask.taskType,
      conditionType: mhTask.conditionType,
      conditionValue: mhTask.conditionValue,
      boxType: mhTask.boxType,
      boxLevel: mhTask.boxLevel,
      isRelease: mhTask.isRelease,
      status: mhTask.status,
      startDate: mhTask.startDate,
      endDate: mhTask.endDate,
      createTime: mhTask.createTime,
    })
    .from(mhTask)
    .where(whereClause)
    .orderBy(desc(mhTask.taskId))
    .offset((page - 1) * limit)
    .limit(limit)

  return {
    total: Number(countRow?.total ?? 0),
    page,
    limit,
    list: rows.map((r) => ({
      task_id: r.taskId,
      name: r.name,
      icon: r.icon,
      task_type: r.taskType,
      condition_type: r.conditionType,
      condition_value: r.conditionValue,
      box_type: r.boxType,
      box_level: r.boxLevel,
      is_release: r.isRelease,
      status: r.status,
      start_date: formatDate(r.startDate),
      end_date: formatDate(r.endDate),
      create_time: r.createTime ? formatTs(r.createTime) : '',
    })),
  }
}

// 对齐 TaskService::getTaskDetail
export async function getTaskDetail(taskId: number) {
  const [model] = await db.select().from(mhTask).where(eq(mhTask.taskId, taskId)).limit(1)
  if (!model) return null

  const rewards = await db
    .select()
    .from(mhTaskReward)
    .where(and(eq(mhTaskReward.taskId, taskId), eq(mhTaskReward.status, STATUS_NORMAL)))

  const domain = await getSourceDomainName()
  const reward_list = []
  for (const val of rewards) {
    const item: Record<string, unknown> = {
      task_reward_id: val.taskRewardId,
      task_id: val.taskId,
      reward_type: val.rewardType,
      reward_value: val.rewardValue,
      num: val.num,
      status: val.status,
      create_time: val.createTime ? formatTs(val.createTime) : '',
    }
    if (val.rewardType === REWARD_TYPE_GOODS) {
      const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, val.rewardValue)).limit(1)
      if (goods) {
        item.name = goods.name
        item.cover_pic = getFullPath(goods.coverPic, domain)
        item.price = goods.price
        item.cost_price = goods.costPrice
        item.recovery_price = goods.recoveryPrice
        item.goods_type = goods.goodsType
      }
    } else if (val.rewardType === REWARD_TYPE_COUPONS) {
      const [coupon] = await db.select().from(mhCoupon).where(eq(mhCoupon.couponId, val.rewardValue)).limit(1)
      if (coupon) {
        item.name = coupon.name
        item.attr_type = coupon.attrType
        item.attr_value = coupon.attrValue
        item.min_price = coupon.minPrice
        item.expire_type = coupon.expireType
        item.expire_day = coupon.expireDay
      }
    }
    reward_list.push(item)
  }

  return {
    task_id: model.taskId,
    name: model.name,
    icon: model.icon,
    task_category: model.taskCategory,
    task_type: model.taskType,
    condition_type: model.conditionType,
    condition_value: model.conditionValue,
    box_type: model.boxType,
    box_level: model.boxLevel,
    introduce: model.introduce,
    expand_id: model.expandId,
    start_date: formatDate(model.startDate),
    end_date: formatDate(model.endDate),
    is_release: model.isRelease,
    status: model.status,
    create_time: model.createTime ? formatTs(model.createTime) : '',
    reward_list,
  }
}

// 对齐 TaskService::addTask
export async function addTask(params: TaskWriteParams) {
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(mhTask)
        .values({
          name: params.task_name,
          icon: params.icon,
          taskCategory: params.task_category,
          taskType: params.task_type,
          conditionType: params.condition_type,
          conditionValue: conditionValueToStore(params.condition_type, params.condition_value),
          boxType: params.box_type,
          boxLevel: params.box_level,
          introduce: params.introduce,
          expandId: params.expand_id,
          startDate: normalizeDateInput(params.start_date),
          endDate: normalizeDateInput(params.end_date),
          isRelease: params.is_release,
          createTime: now,
        })
        .returning({ taskId: mhTask.taskId })

      const taskId = inserted.taskId
      const addGoodsIds: number[] = []
      const taskRewardData = params.reward_list.map((val) => {
        const rewardType = Number(val.reward_type)
        const rewardValue = rewardValueToStore(rewardType, val.reward_value)
        if (rewardType === REWARD_TYPE_GOODS) addGoodsIds.push(rewardValue)
        return {
          taskId,
          rewardType,
          rewardValue,
          num: Number(val.num ?? 1),
          createTime: now,
        }
      })

      await tx.insert(mhTaskReward).values(taskRewardData)

      if (addGoodsIds.length) {
        await updatePlayType(tx, { addGoodsIds, delGoodsIds: [] }, PLAY_TYPE_MH_TASK, now)
      }
    })
  } catch (e) {
    if (e instanceof TaskAdminError) throw e
    console.error('[addTask]', e)
    return false
  }
  return true
}

// 对齐 TaskService::editTask（含误用 mh_vip_rule playType 的旧逻辑）
export async function editTask(taskId: number, params: TaskWriteParams) {
  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      const delRows = await tx
        .select({ rewardValue: mhTaskReward.rewardValue })
        .from(mhTaskReward)
        .where(and(
          eq(mhTaskReward.taskId, taskId),
          eq(mhTaskReward.rewardType, REWARD_TYPE_GOODS),
          eq(mhTaskReward.status, STATUS_NORMAL),
        ))
      const delGoodsIds = delRows.map((r) => r.rewardValue)

      await tx
        .update(mhTaskReward)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhTaskReward.taskId, taskId))

      // PHP edit 写 create_time 而非 update_time
      await tx
        .update(mhTask)
        .set({
          name: params.task_name,
          icon: params.icon,
          taskCategory: params.task_category,
          taskType: params.task_type,
          conditionType: params.condition_type,
          conditionValue: conditionValueToStore(params.condition_type, params.condition_value),
          boxType: params.box_type,
          boxLevel: params.box_level,
          introduce: params.introduce,
          expandId: params.expand_id,
          startDate: normalizeDateInput(params.start_date),
          endDate: normalizeDateInput(params.end_date),
          isRelease: params.is_release,
          createTime: now,
        })
        .where(eq(mhTask.taskId, taskId))

      const addGoodsIds: number[] = []
      const taskRewardData = params.reward_list.map((val) => {
        const rewardType = Number(val.reward_type)
        const rewardValue = rewardValueToStore(rewardType, val.reward_value)
        if (rewardType === REWARD_TYPE_GOODS) addGoodsIds.push(rewardValue)
        return {
          taskId,
          rewardType,
          rewardValue,
          num: Number(val.num ?? 1),
          createTime: now,
        }
      })

      await tx.insert(mhTaskReward).values(taskRewardData)

      if (addGoodsIds.length || delGoodsIds.length) {
        // 旧 PHP editTask 误传 PALY_TYPE['mh_vip_rule']，不擅自改成 mh_task
        await updatePlayType(tx, { addGoodsIds, delGoodsIds }, PLAY_TYPE_MH_VIP, now)
      }
    })
  } catch (e) {
    if (e instanceof TaskAdminError) throw e
    console.error('[editTask]', e)
    return false
  }
  return true
}

export async function delTask(taskId: number) {
  const [model] = await db.select().from(mhTask).where(eq(mhTask.taskId, taskId)).limit(1)
  if (!model) throw new TaskAdminError('數據不存在')
  if (model.isRelease === IS_RELEASE_SHOW) throw new TaskAdminError('数据未下架')

  const now = getHongKongNow()
  await db
    .update(mhTask)
    .set({ status: STATUS_DELETE, updateTime: now })
    .where(eq(mhTask.taskId, taskId))
}

export async function releaseTask(taskId: number) {
  const [model] = await db.select().from(mhTask).where(eq(mhTask.taskId, taskId)).limit(1)
  if (!model) throw new TaskAdminError('數據不存在')

  const now = getHongKongNow()
  // abs(is_release - 1) 翻转上下架
  await db
    .update(mhTask)
    .set({ isRelease: Math.abs(Number(model.isRelease) - 1), updateTime: now })
    .where(eq(mhTask.taskId, taskId))
}

export type TaskReceiveListParams = {
  page: number
  limit: number
  task_id: number
  code: string
  start_date: string
  end_date: string
}

// 对齐 TaskRewardReceiveLogModel::getTaskReceiveList + TaskService::taskRewardReceiveHandle
export async function getTaskReceiveList(params: TaskReceiveListParams) {
  const { page, limit } = params
  const whereParts: SQL[] = []
  if (params.code) whereParts.push(eq(mhUser.code, params.code))
  if (params.task_id) whereParts.push(eq(mhTaskRewardReceiveLog.taskId, params.task_id))
  // PHP 按字符串比较 create_time
  if (params.start_date) whereParts.push(sql`${mhTaskRewardReceiveLog.createTime} >= ${params.start_date}`)
  if (params.end_date) whereParts.push(sql`${mhTaskRewardReceiveLog.createTime} <= ${params.end_date}`)

  const whereClause = whereParts.length ? and(...whereParts) : undefined

  const [countRow] = await db
    .select({ total: count() })
    .from(mhTaskRewardReceiveLog)
    .leftJoin(mhUser, eq(mhTaskRewardReceiveLog.uid, mhUser.uid))
    .where(whereClause)

  const rows = await db
    .select({
      code: mhUser.code,
      phone: mhUser.phone,
      nickname: mhUser.nickname,
      taskId: mhTaskRewardReceiveLog.taskId,
      sourceId: mhTaskRewardReceiveLog.sourceId,
      rewardType: mhTaskRewardReceiveLog.rewardType,
      rewardValue: mhTaskRewardReceiveLog.rewardValue,
      num: mhTaskRewardReceiveLog.num,
      createTime: mhTaskRewardReceiveLog.createTime,
    })
    .from(mhTaskRewardReceiveLog)
    .leftJoin(mhUser, eq(mhTaskRewardReceiveLog.uid, mhUser.uid))
    .where(whereClause)
    .orderBy(desc(mhTaskRewardReceiveLog.createTime), desc(mhTaskRewardReceiveLog.taskReceiveLogId))
    .offset((page - 1) * limit)
    .limit(limit)

  const domain = await getSourceDomainName()
  const list = []
  for (const val of rows) {
    const item: Record<string, unknown> = {
      code: val.code,
      phone: val.phone,
      nickname: val.nickname,
      task_id: val.taskId,
      source_id: val.sourceId,
      reward_type: val.rewardType,
      reward_value: val.rewardValue,
      num: val.num,
      create_time: val.createTime ? formatTs(val.createTime) : '',
    }
    if (val.rewardType === REWARD_TYPE_GOODS) {
      const [goods] = await db.select().from(mhGoods).where(eq(mhGoods.goodsId, val.rewardValue)).limit(1)
      if (goods) {
        item.name = goods.name
        item.cover_pic = getFullPath(goods.coverPic, domain)
        item.price = goods.price
        item.cost_price = goods.costPrice
        item.recovery_price = goods.recoveryPrice
        item.goods_type = goods.goodsType
      }
    } else if (val.rewardType === REWARD_TYPE_COUPONS) {
      const [coupon] = await db.select().from(mhCoupon).where(eq(mhCoupon.couponId, val.rewardValue)).limit(1)
      if (coupon) {
        item.name = coupon.name
        item.attr_type = coupon.attrType
        item.attr_value = coupon.attrValue
        item.min_price = coupon.minPrice
        item.expire_type = coupon.expireType
        item.expire_day = coupon.expireDay
      }
    }
    list.push(item)
  }

  return {
    total: Number(countRow?.total ?? 0),
    page,
    limit,
    list,
  }
}

export { TASK_TYPE_WEEK, IS_RELEASE_HIDE, STATUS_NORMAL }
