import 'server-only'
import { and, count, desc, eq, gte, lte, sql, sum } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhGoods,
  mhIntegralLog,
  mhMonopoly,
  mhMonopolyStepLog,
  mhMonopolyUser,
  mhPointsLog,
  mhPrizeBag,
  mhTask,
  mhTaskReward,
  mhTaskRewardReceiveLog,
  mhUser,
  mhUserCoupons,
  mhUserCouponsSourceRecord,
  mhUserStatistics,
  mhUserStatisticsLevel,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { fenToYuan, getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'
import { setUserProfit } from '@/lib/client/limited-side-effects'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import {
  dbTimestampGte,
  dbTimestampLte,
  getHongKongDateString,
  getHongKongNow,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'

export class TaskError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TaskError'
  }
}

const STATUS_NORMAL = 0
const IS_RELEASE_SHOW = 1
const TASK_CATEGORY_MILLIONAIRE = 2
const TASK_TYPE_DAY = 1
const TASK_TYPE_WEEK = 2
const CONDITION_CASH = 0
const CONDITION_NUM = 1
const CONDITION_LEVEL_NUM = 2
const CONDITION_INTEGRAL = 3
const BOX_LEVEL_ALL = 0
const BOX_TYPE_ALL = 0

const SOURCE_AD = 0
const SOURCE_QRCODE = 1
const SOURCE_DAY = 5
const SOURCE_WEEK = 6

const REWARD_POINTS = 0
const REWARD_GOODS = 1
const REWARD_COUPONS = 2
const REWARD_INTEGRAL = 3
const REWARD_MONOPOLY_STEP = 4

const POINTS_SRC_AD = 12
const POINTS_SRC_KEFU = 13
const POINTS_SRC_DAILY = 17
const POINTS_SRC_WEEKLY = 18
const TYPE_ADD = 1
const COUPON_SRC_TASK = 9
const PRIZE_SRC_TASK = 18
const GOODS_TYPE_BOX = 4
const ACTION_GOODSBOX = 7
const ACTION_NORMAL = 0
const EXPIRE_TYPE_DAY = 1
const MONOPOLY_STEP_SRC_TASK = 1 // MonopolyStepLog::SOURCE_ID_TASK 旧值，按任务发放

const POINTS_INTRODUCE: Record<number, string> = {
  12: '查看新人廣告獎勵',
  13: '查看客服二維碼獎勵',
  14: '更新用戶基礎資訊獎勵',
  17: '每日任務獎勵',
  18: '每週任務獎勵',
  20: 'VIP每日獎勵',
}

function formatHkTime(date: Date | string | null | undefined): string {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  return toHongKongTimestamp(d).replace('T', ' ').slice(0, 19)
}

async function withUserLock<T>(uid: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', 5, 'NX')
  if (!locked) throw new TaskError('操作過於頻繁,請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
}

async function isCompleted(opts: {
  uid: number
  sourceId: number
  taskId?: number
  value?: number
  startTime?: Date | string
  endTime?: Date | string
}): Promise<boolean> {
  const conditions = [
    eq(mhTaskRewardReceiveLog.uid, opts.uid),
    eq(mhTaskRewardReceiveLog.sourceId, opts.sourceId),
  ]
  if (opts.taskId && opts.taskId > 0) conditions.push(eq(mhTaskRewardReceiveLog.taskId, opts.taskId))
  if (opts.value && opts.value > 0) conditions.push(eq(mhTaskRewardReceiveLog.value, opts.value))
  if (opts.startTime) conditions.push(dbTimestampGte(mhTaskRewardReceiveLog.createTime, opts.startTime))
  if (opts.endTime) conditions.push(dbTimestampLte(mhTaskRewardReceiveLog.createTime, opts.endTime))
  const [row] = await db
    .select({ id: mhTaskRewardReceiveLog.taskReceiveLogId })
    .from(mhTaskRewardReceiveLog)
    .where(and(...conditions))
    .limit(1)
  return Boolean(row)
}

// —— 新人福利 ——
export async function listNewWelfare(uid: number) {
  const domain = await getSourceDomainName()
  const [
    adSwitch, adIcon, adPoints, adValue,
    kefuSwitch, kefuIcon, kefuPoints, kefuValue,
    userSwitch, userIcon, userPoints,
  ] = await Promise.all([
    getConfigValue('vip_ad_switch', '0'),
    getConfigValue('vip_ad_icon', ''),
    getConfigValue('vip_ad_points', '0'),
    getConfigValue('vip_ad', ''),
    getConfigValue('vip_kefu_switch', '0'),
    getConfigValue('vip_kefu_icon', ''),
    getConfigValue('vip_kefu_points', '0'),
    getConfigValue('vip_kefu', ''),
    getConfigValue('vip_user_setting_switch', '0'),
    getConfigValue('vip_user_setting_icon', ''),
    getConfigValue('vip_user_setting_points', '0'),
  ])

  const [adDone, kefuDone, userDone] = await Promise.all([
    isCompleted({ uid, sourceId: SOURCE_AD }),
    isCompleted({ uid, sourceId: SOURCE_QRCODE }),
    isCompleted({ uid, sourceId: 2 }),
  ])

  return [
    {
      type: 0,
      switch: adSwitch,
      icon: getFullPath(adIcon, domain),
      points: adPoints,
      value: getFullPath(adValue, domain),
      status: adDone ? 1 : 0,
    },
    {
      type: 1,
      switch: kefuSwitch,
      icon: getFullPath(kefuIcon, domain),
      points: kefuPoints,
      value: getFullPath(kefuValue, domain),
      status: kefuDone ? 1 : 0,
    },
    {
      type: 2,
      switch: userSwitch,
      icon: getFullPath(userIcon, domain),
      points: userPoints,
      value: '',
      status: userDone ? 1 : 0,
    },
  ]
}

export async function receiveNewWelfare(uid: number, sourceId: number) {
  if (sourceId !== SOURCE_AD && sourceId !== SOURCE_QRCODE) {
    throw new TaskError('來源參數錯誤')
  }
  const vipSwitchName = sourceId === SOURCE_AD ? 'vip_ad_switch' : 'vip_kefu_switch'
  const vipPointsName = sourceId === SOURCE_AD ? 'vip_ad_points' : 'vip_kefu_points'
  const pointsSourceId = sourceId === SOURCE_AD ? POINTS_SRC_AD : POINTS_SRC_KEFU

  const [switchVal, pointsYuan] = await Promise.all([
    getConfigValue(vipSwitchName, '0'),
    getConfigValue(vipPointsName, '0'),
  ])
  if (Number(switchVal) <= 0 || Number(pointsYuan) <= 0) {
    throw new TaskError('任務未開放')
  }

  return withUserLock(uid, async () => {
    if (await isCompleted({ uid, sourceId })) {
      throw new TaskError('任務已完成')
    }
    const pointsFen = yuanToFen(pointsYuan)
    const now = getHongKongNow()
    const [user] = await db
      .select({ uid: mhUser.uid, points: mhUser.points })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (!user) throw new TaskError('用戶不存在')

    await db.transaction(async (tx) => {
      const updated = await tx
        .update(mhUser)
        .set({ points: sql`${mhUser.points} + ${pointsFen}` }) // mh_user 无 update_time 列
        .where(and(eq(mhUser.uid, uid), eq(mhUser.points, user.points)))
        .returning({ uid: mhUser.uid })
      if (!updated.length) throw new TaskError('積分發放失敗')

      await tx.insert(mhPointsLog).values({
        uid,
        type: TYPE_ADD,
        before: user.points,
        num: pointsFen,
        after: user.points + pointsFen,
        introduce: POINTS_INTRODUCE[pointsSourceId] || '',
        sourceId: pointsSourceId,
        createTime: now,
      })
      await tx.insert(mhTaskRewardReceiveLog).values({
        uid,
        taskId: 0,
        sourceId,
        value: 0,
        rewardType: REWARD_POINTS,
        rewardValue: pointsFen,
        num: 1,
        createTime: now,
      })
    })
    return null
  })
}

// —— 积分记录 ——
export async function getPointsRecord(uid: number, page: number, pageSize: number) {
  const where = and(eq(mhPointsLog.uid, uid), eq(mhPointsLog.type, TYPE_ADD))
  const [totalRow] = await db.select({ c: count() }).from(mhPointsLog).where(where)
  const rows = await db
    .select({
      type: mhPointsLog.type,
      num: mhPointsLog.num,
      introduce: mhPointsLog.introduce,
      sourceId: mhPointsLog.sourceId,
      createTime: mhPointsLog.createTime,
    })
    .from(mhPointsLog)
    .where(where)
    .orderBy(desc(mhPointsLog.createTime))
    .offset((page - 1) * pageSize)
    .limit(pageSize)

  return {
    total: Number(totalRow?.c ?? 0),
    list: rows.map(item => ({
      type: item.type,
      num: fenToYuan(item.num),
      introduce: item.introduce || '',
      source_id: item.sourceId,
      create_time: formatHkTime(item.createTime),
    })),
  }
}

async function sumStat(opts: {
  uid: number
  field: 'amount' | 'buy_num' | 'integral'
  dateEq?: string
  dateGte?: string
  dateLte?: string
  boxType?: number
}) {
  const conditions = [eq(mhUserStatistics.uid, opts.uid)]
  if (opts.dateEq) conditions.push(eq(mhUserStatistics.date, opts.dateEq))
  if (opts.dateGte) conditions.push(gte(mhUserStatistics.date, opts.dateGte))
  if (opts.dateLte) conditions.push(lte(mhUserStatistics.date, opts.dateLte))
  if (opts.boxType != null && opts.boxType !== BOX_TYPE_ALL) {
    conditions.push(eq(mhUserStatistics.boxType, opts.boxType))
  }
  const col = opts.field === 'amount'
    ? mhUserStatistics.amount
    : opts.field === 'buy_num'
      ? mhUserStatistics.buyNum
      : mhUserStatistics.integral
  const [row] = await db.select({ v: sum(col) }).from(mhUserStatistics).where(and(...conditions))
  return Number(row?.v ?? 0)
}

async function sumLevelBuy(opts: {
  uid: number
  dateEq?: string
  dateGte?: string
  dateLte?: string
  boxType: number
  level: number
}) {
  const conditions = [
    eq(mhUserStatisticsLevel.uid, opts.uid),
    eq(mhUserStatisticsLevel.boxType, opts.boxType),
    eq(mhUserStatisticsLevel.level, opts.level),
  ]
  if (opts.dateEq) conditions.push(eq(mhUserStatisticsLevel.date, opts.dateEq))
  if (opts.dateGte) conditions.push(gte(mhUserStatisticsLevel.date, opts.dateGte))
  if (opts.dateLte) conditions.push(lte(mhUserStatisticsLevel.date, opts.dateLte))
  const [row] = await db
    .select({ v: sum(mhUserStatisticsLevel.buyNum) })
    .from(mhUserStatisticsLevel)
    .where(and(...conditions))
  return Number(row?.v ?? 0)
}

type TaskRow = {
  task_id: number
  name: string
  icon: string
  task_type: number
  condition_type: number
  condition_value: number
  box_type: number
  box_level: number
  introduce: string | null
  start_date: string | null
  end_date: string | null
  task_category?: number
  expand_id?: number
}

async function getReceiveStatus(uid: number, currentDate: string, task: TaskRow) {
  const isWeek = task.task_type === TASK_TYPE_WEEK
  const sourceId = isWeek ? SOURCE_WEEK : SOURCE_DAY
  const completed = isWeek
    ? await isCompleted({ uid, sourceId, taskId: task.task_id })
    : await isCompleted({
      uid,
      sourceId,
      taskId: task.task_id,
      startTime: `${currentDate}T00:00:00+08:00`,
      endTime: `${currentDate}T23:59:59+08:00`,
    })

  const completeVal = [CONDITION_CASH, CONDITION_INTEGRAL].includes(task.condition_type)
    ? fenToYuan(task.condition_value)
    : task.condition_value

  if (completed) return { status: 2, undone: completeVal, complete: completeVal }

  const start = task.start_date ? String(task.start_date).slice(0, 10) : currentDate
  const end = task.end_date ? String(task.end_date).slice(0, 10) : currentDate
  const boxType = task.box_type

  if (task.condition_type === CONDITION_CASH) {
    const amount = await sumStat({
      uid,
      field: 'amount',
      ...(isWeek
        ? { dateGte: start, dateLte: end, boxType }
        : { dateEq: currentDate, boxType }),
    })
    if (amount >= task.condition_value) return { status: 1, undone: completeVal, complete: completeVal }
    return { status: 0, undone: fenToYuan(amount), complete: completeVal }
  }

  if (task.condition_type === CONDITION_NUM) {
    const buyNum = await sumStat({
      uid,
      field: 'buy_num',
      ...(isWeek
        ? { dateGte: start, dateLte: end, boxType }
        : { dateEq: currentDate, boxType }),
    })
    if (buyNum >= task.condition_value) return { status: 1, undone: completeVal, complete: completeVal }
    return { status: 0, undone: buyNum, complete: completeVal }
  }

  if (task.condition_type === CONDITION_LEVEL_NUM) {
    let buyNum = 0
    if (boxType === BOX_TYPE_ALL || task.box_level === BOX_LEVEL_ALL) {
      buyNum = await sumStat({
        uid,
        field: 'buy_num',
        ...(isWeek
          ? { dateGte: start, dateLte: end, boxType }
          : { dateEq: currentDate, boxType }),
      })
    }
    else {
      buyNum = await sumLevelBuy({
        uid,
        boxType,
        level: task.box_level,
        ...(isWeek
          ? { dateGte: start, dateLte: end }
          : { dateEq: currentDate }),
      })
    }
    if (buyNum >= task.condition_value) return { status: 1, undone: completeVal, complete: completeVal }
    return { status: 0, undone: buyNum, complete: completeVal }
  }

  if (task.condition_type === CONDITION_INTEGRAL) {
    const integral = await sumStat({
      uid,
      field: 'integral',
      ...(isWeek
        ? { dateGte: start, dateLte: end, boxType }
        : { dateEq: currentDate, boxType }),
    })
    if (integral >= task.condition_value) return { status: 1, undone: completeVal, complete: completeVal }
    return { status: 0, undone: fenToYuan(integral), complete: completeVal }
  }

  return { status: 0, undone: 0, complete: 0 }
}

async function taskRewardHandle(taskId: number) {
  const domain = await getSourceDomainName()
  const rewards = await db
    .select({
      rewardType: mhTaskReward.rewardType,
      rewardValue: mhTaskReward.rewardValue,
      num: mhTaskReward.num,
    })
    .from(mhTaskReward)
    .where(and(eq(mhTaskReward.taskId, taskId), eq(mhTaskReward.status, STATUS_NORMAL)))

  const list: Array<Record<string, unknown>> = []
  for (const val of rewards) {
    const item: Record<string, unknown> = {
      reward_type: val.rewardType,
      reward_value: val.rewardValue,
      num: val.num,
    }
    if (val.rewardType === REWARD_POINTS || val.rewardType === REWARD_INTEGRAL) {
      item.reward_value = fenToYuan(val.rewardValue)
    }
    else if (val.rewardType === REWARD_GOODS) {
      const [goods] = await db
        .select({
          name: mhGoods.name,
          coverPic: mhGoods.coverPic,
          price: mhGoods.price,
          costPrice: mhGoods.costPrice,
          recoveryPrice: mhGoods.recoveryPrice,
        })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, val.rewardValue))
        .limit(1)
      if (goods) {
        item.name = goods.name
        item.cover_pic = getFullPath(goods.coverPic, domain)
        item.price = fenToYuan(goods.price)
        item.cost_price = fenToYuan(goods.costPrice)
        item.recovery_price = fenToYuan(goods.recoveryPrice)
      }
    }
    else if (val.rewardType === REWARD_COUPONS) {
      const [coupon] = await db
        .select({
          name: mhCoupon.name,
          attrType: mhCoupon.attrType,
          attrValue: mhCoupon.attrValue,
          minPrice: mhCoupon.minPrice,
          expireType: mhCoupon.expireType,
          expireDay: mhCoupon.expireDay,
        })
        .from(mhCoupon)
        .where(eq(mhCoupon.couponId, val.rewardValue))
        .limit(1)
      if (coupon) {
        item.name = coupon.name
        item.attr_type = coupon.attrType
        item.attr_value = coupon.attrType === 1 ? fenToYuan(coupon.attrValue) : coupon.attrValue
        item.min_price = fenToYuan(coupon.minPrice)
        item.expire_type = coupon.expireType
        item.expire_day = coupon.expireDay
      }
    }
    list.push(item)
  }
  return list
}

export async function listTasks(opts: {
  uid: number
  taskCategory: number
  taskType: number
  page: number
  pageSize: number
}) {
  const today = getHongKongDateString()
  const conditions = [
    eq(mhTask.taskCategory, opts.taskCategory),
    eq(mhTask.taskType, opts.taskType),
    eq(mhTask.isRelease, IS_RELEASE_SHOW),
    eq(mhTask.status, STATUS_NORMAL),
  ]
  if (opts.taskType === TASK_TYPE_WEEK) {
    conditions.push(lte(mhTask.startDate, today))
    conditions.push(gte(mhTask.endDate, today))
  }

  // category=2 富游：计划内不做；仍按旧过滤避免脏数据
  if (opts.taskCategory === TASK_CATEGORY_MILLIONAIRE) {
    return { total: 0, list: [] as Array<Record<string, unknown>> }
  }

  const [totalRow] = await db.select({ c: count() }).from(mhTask).where(and(...conditions))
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
      introduce: mhTask.introduce,
      startDate: mhTask.startDate,
      endDate: mhTask.endDate,
    })
    .from(mhTask)
    .where(and(...conditions))
    .orderBy(desc(mhTask.taskId))
    .offset((opts.page - 1) * opts.pageSize)
    .limit(opts.pageSize)

  const domain = await getSourceDomainName()
  const list: Array<Record<string, unknown>> = []
  for (const row of rows) {
    const task: TaskRow = {
      task_id: row.taskId,
      name: row.name,
      icon: row.icon,
      task_type: row.taskType,
      condition_type: row.conditionType,
      condition_value: row.conditionValue,
      box_type: row.boxType,
      box_level: row.boxLevel,
      introduce: row.introduce,
      start_date: row.startDate ? String(row.startDate).slice(0, 10) : null,
      end_date: row.endDate ? String(row.endDate).slice(0, 10) : null,
    }
    const receive = await getReceiveStatus(opts.uid, today, task)
    const rewardList = await taskRewardHandle(task.task_id)
    list.push({
      task_id: task.task_id,
      name: task.name,
      icon: getFullPath(task.icon, domain),
      task_type: task.task_type,
      condition_type: task.condition_type,
      condition_value: task.condition_type === CONDITION_CASH
        ? fenToYuan(task.condition_value)
        : task.condition_value,
      box_type: task.box_type,
      box_level: task.box_level,
      introduce: task.introduce || '',
      start_date: task.start_date,
      end_date: task.end_date,
      receive_status: receive.status,
      undone: receive.undone,
      complete: receive.complete,
      reward_list: rewardList,
    })
  }

  // 对齐旧 desiredOrder [1,0,2]：可领 → 未完成 → 已领
  const orderRank = (s: number) => (s === 1 ? 0 : s === 0 ? 1 : 2)
  list.sort((a, b) => orderRank(Number(a.receive_status)) - orderRank(Number(b.receive_status)))

  return { total: Number(totalRow?.c ?? 0), list }
}

export async function receiveTaskReward(uid: number, taskId: number) {
  const [taskData] = await db
    .select()
    .from(mhTask)
    .where(and(
      eq(mhTask.taskId, taskId),
      eq(mhTask.isRelease, IS_RELEASE_SHOW),
      eq(mhTask.status, STATUS_NORMAL),
    ))
    .limit(1)
  if (!taskData) throw new TaskError('任務未開放')

  const today = getHongKongDateString()
  if (taskData.taskType === TASK_TYPE_WEEK) {
    const start = taskData.startDate ? String(taskData.startDate).slice(0, 10) : ''
    const end = taskData.endDate ? String(taskData.endDate).slice(0, 10) : ''
    if (start && end && (today < start || today > end)) {
      throw new TaskError('任務未開始')
    }
  }
  if (taskData.taskCategory === TASK_CATEGORY_MILLIONAIRE) {
    throw new TaskError('任務未開始') // 富游未迁
  }

  const rewards = await db
    .select()
    .from(mhTaskReward)
    .where(and(eq(mhTaskReward.taskId, taskId), eq(mhTaskReward.status, STATUS_NORMAL)))
  if (!rewards.length) throw new TaskError('未找到可領取獎品')

  return withUserLock(uid, async () => {
    const status = await getReceiveStatus(uid, today, {
      task_id: taskData.taskId,
      name: taskData.name,
      icon: taskData.icon,
      task_type: taskData.taskType,
      condition_type: taskData.conditionType,
      condition_value: taskData.conditionValue,
      box_type: taskData.boxType,
      box_level: taskData.boxLevel,
      introduce: taskData.introduce,
      start_date: taskData.startDate ? String(taskData.startDate).slice(0, 10) : null,
      end_date: taskData.endDate ? String(taskData.endDate).slice(0, 10) : null,
    })
    if (status.status === 2) throw new TaskError('獎勵已領取')
    if (status.status !== 1) throw new TaskError('任務未完成')

    const [user] = await db.select().from(mhUser).where(eq(mhUser.uid, uid)).limit(1)
    if (!user) throw new TaskError('用戶不存在')

    const now = getHongKongNow()
    const pointsSourceId = taskData.taskType === TASK_TYPE_DAY ? POINTS_SRC_DAILY : POINTS_SRC_WEEKLY
    const logSourceId = taskData.taskType === TASK_TYPE_DAY ? SOURCE_DAY : SOURCE_WEEK

    await db.transaction(async (tx) => {
      let points = Number(user.points)
      let integral = Number(user.integral)

      for (const val of rewards) {
        if (val.rewardType === REWARD_POINTS) {
          const updated = await tx
            .update(mhUser)
            .set({ points: sql`${mhUser.points} + ${val.rewardValue}` })
            .where(and(eq(mhUser.uid, uid), eq(mhUser.points, points)))
            .returning({ uid: mhUser.uid })
          if (!updated.length) throw new TaskError('積分發放失敗')
          await tx.insert(mhPointsLog).values({
            uid,
            type: TYPE_ADD,
            before: points,
            num: val.rewardValue,
            after: points + val.rewardValue,
            introduce: POINTS_INTRODUCE[pointsSourceId] || '',
            sourceId: pointsSourceId,
            createTime: now,
          })
          await tx.insert(mhTaskRewardReceiveLog).values({
            uid, taskId, sourceId: logSourceId, value: 0,
            rewardType: REWARD_POINTS, rewardValue: val.rewardValue, num: 1, createTime: now,
          })
          points += val.rewardValue
        }
        else if (val.rewardType === REWARD_GOODS) {
          const [goods] = await tx.select().from(mhGoods).where(eq(mhGoods.goodsId, val.rewardValue)).limit(1)
          if (!goods) throw new TaskError('商品不存在')
          const bags = []
          for (let i = 0; i < val.num; i++) {
            bags.push({
              uid,
              goodsId: goods.goodsId,
              price: goods.price,
              costPrice: goods.costPrice,
              recoveryPrice: goods.recoveryPrice,
              sourceId: PRIZE_SRC_TASK,
              actionStatus: goods.goodsType === GOODS_TYPE_BOX ? ACTION_GOODSBOX : ACTION_NORMAL,
              customData: JSON.stringify({ task_id: taskId }),
              createTime: now,
            })
          }
          if (bags.length) await tx.insert(mhPrizeBag).values(bags)
          await tx.insert(mhTaskRewardReceiveLog).values({
            uid, taskId, sourceId: logSourceId, value: 0,
            rewardType: REWARD_GOODS, rewardValue: val.rewardValue, num: val.num, createTime: now,
          })
          await setUserProfit(tx, uid, Number(goods.costPrice) * val.num)
        }
        else if (val.rewardType === REWARD_COUPONS) {
          const [coupon] = await tx.select().from(mhCoupon).where(eq(mhCoupon.couponId, val.rewardValue)).limit(1)
          if (!coupon) throw new TaskError('優惠券不存在')
          let expireTime = 0
          if (coupon.expireType === EXPIRE_TYPE_DAY) {
            const ymd = getHongKongDateString()
            const yesterdayEnd = Date.parse(`${ymd}T00:00:00+08:00`) - 1000
            expireTime = Math.floor(yesterdayEnd / 1000) + coupon.expireDay * 86400
          }
          for (let i = 0; i < val.num; i++) {
            const [uc] = await tx.insert(mhUserCoupons).values({
              uid, couponId: coupon.couponId, expireTime, sourceId: COUPON_SRC_TASK, status: 0, createTime: now,
            }).returning({ id: mhUserCoupons.userCouponId })
            if (!uc) throw new TaskError('優惠券發放失敗')
            await tx.insert(mhUserCouponsSourceRecord).values({
              userCouponId: uc.id, sendUid: 0, receiveUid: uid, couponId: coupon.couponId,
              sourceId: COUPON_SRC_TASK, introduce: `任務ID：${taskId}`, createTime: now,
            })
          }
          await tx.insert(mhTaskRewardReceiveLog).values({
            uid, taskId, sourceId: logSourceId, value: 0,
            rewardType: REWARD_COUPONS, rewardValue: val.rewardValue, num: val.num, createTime: now,
          })
        }
        else if (val.rewardType === REWARD_INTEGRAL) {
          const updated = await tx
            .update(mhUser)
            .set({ integral: sql`${mhUser.integral} + ${val.rewardValue}` })
            .where(and(eq(mhUser.uid, uid), eq(mhUser.integral, integral)))
            .returning({ uid: mhUser.uid })
          if (!updated.length) throw new TaskError('系統錯誤')
          await tx.insert(mhIntegralLog).values({
            uid,
            type: TYPE_ADD,
            before: integral,
            num: val.rewardValue,
            after: integral + val.rewardValue,
            introduce: '任務獎勵',
            sourceId: 0,
            createTime: now,
          })
          await tx.insert(mhTaskRewardReceiveLog).values({
            uid, taskId, sourceId: logSourceId, value: 0,
            rewardType: REWARD_INTEGRAL, rewardValue: val.rewardValue, num: 1, createTime: now,
          })
          await setUserProfit(tx, uid, val.rewardValue)
          integral += val.rewardValue
        }
        else if (val.rewardType === REWARD_MONOPOLY_STEP) {
          // 基础任务发当前上架大富翁步数
          const [monopoly] = await tx
            .select({ monopolyId: mhMonopoly.monopolyId })
            .from(mhMonopoly)
            .where(and(eq(mhMonopoly.isRelease, IS_RELEASE_SHOW), eq(mhMonopoly.status, STATUS_NORMAL)))
            .orderBy(desc(mhMonopoly.monopolyId))
            .limit(1)
          if (!monopoly) throw new TaskError('系統錯誤')
          const [mu] = await tx
            .select()
            .from(mhMonopolyUser)
            .where(and(eq(mhMonopolyUser.uid, uid), eq(mhMonopolyUser.monopolyId, monopoly.monopolyId)))
            .limit(1)
          const before = mu ? Number(mu.monopolyNum) : 0
          if (mu) {
            await tx.update(mhMonopolyUser)
              .set({ monopolyNum: sql`${mhMonopolyUser.monopolyNum} + ${val.rewardValue}`, updateTime: now })
              .where(eq(mhMonopolyUser.monopolyUserId, mu.monopolyUserId))
          }
          else {
            await tx.insert(mhMonopolyUser).values({
              uid, monopolyId: monopoly.monopolyId, monopolyNum: val.rewardValue, createTime: now, updateTime: now,
            })
          }
          await tx.insert(mhMonopolyStepLog).values({
            uid, taskId, type: TYPE_ADD, before, after: before + val.rewardValue,
            num: val.rewardValue, sourceId: MONOPOLY_STEP_SRC_TASK, introduce: '', createTime: now,
          })
          await tx.insert(mhTaskRewardReceiveLog).values({
            uid, taskId, sourceId: logSourceId, value: 0,
            rewardType: REWARD_MONOPOLY_STEP, rewardValue: val.rewardValue, num: 1, createTime: now,
          })
        }
      }
    })
    return null
  })
}
