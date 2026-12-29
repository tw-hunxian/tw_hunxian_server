import { and, count, desc, eq, inArray, like, or, sql, type SQL } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhCoupon,
  mhGoods,
  mhMonopoly,
  mhMonopolyGrid,
  mhMonopolyGridConfig,
  mhMonopolyLog,
  mhMonopolyLottery,
  mhMonopolyUserGame,
  mhTask,
  mhTaskReward,
  mhUser,
} from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import { getMonopolyGridNum } from '@/lib/env'
import {
  getHongKongNow,
  parseDbTimestamp,
  parseHongKongDatetimeLocal,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const IS_RELEASE_HIDE = 0
const IS_RELEASE_SHOW = 1
const TASK_TYPE_DAY = 1
const TASK_TYPE_WEEK = 2
const CONDITION_TYPE_CASH = 0
const CONDITION_TYPE_INTEGRAL_NUM = 3
const REWARD_TYPE_POINTS = 0
const REWARD_TYPE_INTEGRAL = 3
const TYPE_ONE = 1 // 前进
const TYPE_TWO = 2 // 后退
const TYPE_THREE = 3 // 积分
const TYPE_FOUR = 4 // 平台币
const TYPE_FIVE = 5 // 商品
const TYPE_SIX = 6 // 优惠券
const TYPE_EIGHT = 8 // 无限赏
const TYPE_NINE = 9 // 盲盒币
const REWARD_TYPE_GOODS = 5
const PLAY_TYPE_MH_MONOPOLY = 15 // GoodsModel::GOODS_USE_AREA_MONOPOLY
const STAT_TYPES = [3, 4, 5, 6, 7, 8, 9]

export class MonopolyAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MonopolyAdminError'
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export type GridRewardItem = {
  type: number
  reward_value: number | string
  num: number
}

export type GridItem = {
  grid_num: number
  cover_pic: string
  reward_list: GridRewardItem[]
}

export type MonopolyTaskReward = {
  reward_type: number
  reward_value: number | string
  num: number
}

export type MonopolyTaskItem = {
  task_id?: number
  task_name: string
  icon: string
  task_category: number
  task_type: number
  condition_type: number
  condition_value: number | string
  box_type: number
  box_level: number
  introduce?: string
  reward_list: MonopolyTaskReward[]
}

export type EditMonopolyParams = {
  monopoly_id?: number
  title: string
  introduce: string
  is_loop: number
  monopoly: GridItem[]
  task?: MonopolyTaskItem[]
}

function getMonopolyStartNum(): number {
  const n = Number(process.env.MONOPOLY_START_NUM ?? 1)
  return Number.isFinite(n) ? n : 1
}

function getMonopolyEndNum(): number {
  const n = Number(process.env.MONOPOLY_END_NUM ?? 6)
  return Number.isFinite(n) ? n : 6
}

function formatDateYmd(v: unknown): string {
  if (v == null || v === '') return ''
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
  return String(v).slice(0, 10)
}

function normalizeDateInput(raw: unknown): string | null {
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

async function checkMonopolyGoodsStillUsed(tx: Tx, goodsId: number): Promise<boolean> {
  const [hit] = await tx
    .select({ id: mhMonopolyGridConfig.mConfigId })
    .from(mhMonopolyGridConfig)
    .where(and(
      eq(mhMonopolyGridConfig.type, REWARD_TYPE_GOODS),
      eq(mhMonopolyGridConfig.value, goodsId),
      eq(mhMonopolyGridConfig.status, STATUS_NORMAL),
    ))
    .limit(1)
  return !!hit
}

// 对齐 GoodsModel::updatePlayType（mh_monopoly = 15）
async function updatePlayType(
  tx: Tx,
  goodsIds: { addGoodsIds?: number[], delGoodsIds?: number[] },
  now: Date,
) {
  const playKey = String(PLAY_TYPE_MH_MONOPOLY)
  const addIds = [...new Set((goodsIds.addGoodsIds ?? []).filter((id) => Number.isFinite(id) && id > 0))]
  const delIds = [...new Set((goodsIds.delGoodsIds ?? []).filter((id) => Number.isFinite(id) && id > 0))]
  if (!addIds.length && !delIds.length) return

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
        const stillUsed = await checkMonopolyGoodsStillUsed(tx, goodsData.goodsId)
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

type ForwardBackItem = { type: number, reward_value: number, grid_num: number }

// 对齐 MonopolyService::recursion
function recursion(
  key: number,
  gridData2: Record<number, ForwardBackItem>,
  gridNum = 0,
): number {
  if (gridNum > 0) delete gridData2[gridNum]
  if (gridData2[key]) {
    const data = gridData2[key]
    if (data.type === TYPE_TWO) {
      return recursion(data.grid_num - data.reward_value, gridData2, data.grid_num)
    }
    return recursion(data.grid_num + data.reward_value, gridData2, data.grid_num)
  }
  return key
}

// 对齐 MonopolyService::checkMonopolyGrid
export function checkMonopolyGrid(data: GridItem[], totalGrid: number): true | string {
  const checkData: ForwardBackItem[] = []
  const gridTotalNum: number[] = []
  for (const value of data) {
    gridTotalNum.push(value.grid_num)
    for (const v of value.reward_list) {
      if (v.type === TYPE_ONE || v.type === TYPE_TWO) {
        checkData.push({
          type: v.type,
          reward_value: Number(v.reward_value),
          grid_num: value.grid_num,
        })
      }
    }
  }
  if (new Set(gridTotalNum).size !== totalGrid) {
    return '活動格子格式有誤，请聯繫管理員'
  }
  if (checkData.length > 0) {
    const gridData2: Record<number, ForwardBackItem> = {}
    for (const item of checkData) gridData2[item.grid_num] = item
    for (const value of checkData) {
      if (value.type === TYPE_ONE) {
        const key = value.grid_num + value.reward_value
        if (gridData2[key]) {
          const gridCheckNum = recursion(key, { ...gridData2 }, value.grid_num)
          if (gridCheckNum === value.grid_num) {
            return '前进与后退配置有概率形成死循环，请检查'
          }
        }
      } else {
        const key = value.grid_num - value.reward_value
        if (gridData2[key]) {
          const gridCheckNum = recursion(key, { ...gridData2 }, value.grid_num)
          if (gridCheckNum === value.grid_num) {
            return '前进与后退配置有概率形成死循环，请检查'
          }
        }
      }
    }
  }
  return true
}

// 对齐 MonopolyModel::getMonopolyList 时间重叠三路 orWhere（编辑时不排除自身，取 first 再比 id）
async function findFirstOverlapMonopoly(startTime: Date, endTime: Date) {
  const startTs = toHongKongTimestamp(startTime)
  const endTs = toHongKongTimestamp(endTime)
  const overlap = or(
    and(
      sql`${mhMonopoly.startTime} <= ${startTs}::timestamptz`,
      sql`${mhMonopoly.endTime} >= ${endTs}::timestamptz`,
    ),
    and(
      sql`${mhMonopoly.startTime} >= ${startTs}::timestamptz`,
      sql`${mhMonopoly.startTime} < ${endTs}::timestamptz`,
    ),
    and(
      sql`${mhMonopoly.endTime} > ${startTs}::timestamptz`,
      sql`${mhMonopoly.endTime} <= ${endTs}::timestamptz`,
    ),
  )!
  const [row] = await db
    .select({ monopolyId: mhMonopoly.monopolyId })
    .from(mhMonopoly)
    .where(and(eq(mhMonopoly.status, STATUS_NORMAL), overlap))
    .limit(1)
  return row ?? null
}

export function parseActivityDayRange(startDate: string, endDate: string): { startTime: Date, endTime: Date } {
  // PHP: start_time.' 00:00:00' / end_time.' 23:59:59'
  const startTime = parseHongKongDatetimeLocal(`${startDate.trim()} 00:00:00`)
  const endTime = parseHongKongDatetimeLocal(`${endDate.trim()} 23:59:59`)
  if (!startTime || !endTime) throw new MonopolyAdminError('時間有誤，請重新選擇')
  return { startTime, endTime }
}

// 对齐 MonopolyController::editMonopoly 前置校验（时间 / 进行中 / 未下架 / 重叠）
export async function assertEditMonopolyAllowed(
  monopolyId: number | undefined,
  startTime: Date,
  endTime: Date,
) {
  const startTs = toHongKongTimestamp(startTime)
  const endTs = toHongKongTimestamp(endTime)
  if (startTs >= endTs) throw new MonopolyAdminError('時間有誤，請重新選擇')

  if (monopolyId != null && monopolyId > 0) {
    const [model] = await db
      .select()
      .from(mhMonopoly)
      .where(eq(mhMonopoly.monopolyId, monopolyId))
      .limit(1)
    if (!model) throw new MonopolyAdminError('大富翁未找到')
    if (model.status === STATUS_DELETE) throw new MonopolyAdminError('大富翁已被刪除')

    const now = getHongKongNow()
    if (model.isRelease === IS_RELEASE_SHOW) {
      const st = parseDbTimestamp(model.startTime)
      const et = parseDbTimestamp(model.endTime)
      // 进行中不可改；已上架但未进行中也直接拒绝（data_not_release）
      if (st && et && st <= now && et >= now) {
        throw new MonopolyAdminError('當前大富翁正在進行中，不能修改')
      }
      throw new MonopolyAdminError('数据未下架')
    }

    const overlap = await findFirstOverlapMonopoly(startTime, endTime)
    if (overlap && overlap.monopolyId !== monopolyId) {
      throw new MonopolyAdminError('大富翁時間範圍重疊')
    }
  } else {
    const overlap = await findFirstOverlapMonopoly(startTime, endTime)
    if (overlap) throw new MonopolyAdminError('大富翁時間範圍重疊')
  }
}

async function addTaskInTx(tx: Tx, params: {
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
  reward_list: MonopolyTaskReward[]
}, now: Date) {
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
  if (!inserted) throw new MonopolyAdminError('活动玩法奖添加失败-任务添加失败')

  const taskRewardData = params.reward_list.map((val) => ({
    taskId: inserted.taskId,
    rewardType: Number(val.reward_type),
    rewardValue: rewardValueToStore(Number(val.reward_type), val.reward_value),
    num: Number(val.num ?? 1),
    createTime: now,
  }))
  await tx.insert(mhTaskReward).values(taskRewardData)
}

async function editTaskInTx(tx: Tx, taskId: number, params: {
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
  reward_list: MonopolyTaskReward[]
}, now: Date) {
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

  const taskRewardData = params.reward_list.map((val) => ({
    taskId,
    rewardType: Number(val.reward_type),
    rewardValue: rewardValueToStore(Number(val.reward_type), val.reward_value),
    num: Number(val.num ?? 1),
    createTime: now,
  }))
  await tx.insert(mhTaskReward).values(taskRewardData)
}

// 对齐 MonopolyService::editMonopoly
export async function editMonopoly(
  params: EditMonopolyParams,
  startTime: Date,
  endTime: Date,
  adminId: number,
) {
  const now = getHongKongNow()
  const startNum = getMonopolyStartNum()
  const endNum = getMonopolyEndNum()
  const totalGrid = getMonopolyGridNum()
  const check = checkMonopolyGrid(params.monopoly, totalGrid)
  if (check !== true) throw new MonopolyAdminError(check)

  const isEdit = params.monopoly_id != null && params.monopoly_id > 0

  try {
    await db.transaction(async (tx) => {
      const monopolyInData = {
        title: params.title.trim(),
        startTime,
        endTime,
        introduce: params.introduce,
        totalGrid,
        isLoop: params.is_loop,
        isRelease: IS_RELEASE_HIDE, // 新建/编辑始终下架，上架走 releaseStatus
        adminId,
        status: STATUS_NORMAL,
        createTime: now, // PHP 编辑也重写 create_time
        updateTime: now,
      }

      let monopolyId: number
      if (isEdit) {
        const updated = await tx
          .update(mhMonopoly)
          .set(monopolyInData)
          .where(eq(mhMonopoly.monopolyId, params.monopoly_id!))
          .returning({ monopolyId: mhMonopoly.monopolyId })
        if (!updated.length) throw new MonopolyAdminError('活动玩法更新失败')
        monopolyId = params.monopoly_id!
      } else {
        const [inserted] = await tx
          .insert(mhMonopoly)
          .values(monopolyInData)
          .returning({ monopolyId: mhMonopoly.monopolyId })
        if (!inserted) throw new MonopolyAdminError('活动玩法添加失败')
        monopolyId = inserted.monopolyId
      }

      const monopolyGrIdData: Array<{
        monopolyId: number
        gridNum: number
        coverPic: string
        createTime: Date
        updateTime: Date
      }> = []
      const monopolyConfigData: Array<{
        monopolyId: number
        gridNum: number
        type: number
        value: number
        num: number
        createTime: Date
        updateTime: Date
      }> = []
      const goodsIds: number[] = []

      const delGoodsRows = await tx
        .select({ value: mhMonopolyGridConfig.value })
        .from(mhMonopolyGridConfig)
        .where(and(
          eq(mhMonopolyGridConfig.status, STATUS_NORMAL),
          eq(mhMonopolyGridConfig.monopolyId, monopolyId),
          eq(mhMonopolyGridConfig.type, REWARD_TYPE_GOODS),
        ))
      const delGoodsIds = delGoodsRows.map((r) => r.value)

      for (const value of params.monopoly) {
        monopolyGrIdData.push({
          monopolyId,
          gridNum: value.grid_num,
          coverPic: value.cover_pic,
          createTime: now,
          updateTime: now,
        })
        // 软删该格原有奖励后再插入
        await tx
          .update(mhMonopolyGridConfig)
          .set({ status: STATUS_DELETE, updateTime: now })
          .where(and(
            eq(mhMonopolyGridConfig.monopolyId, monopolyId),
            eq(mhMonopolyGridConfig.gridNum, value.grid_num),
            eq(mhMonopolyGridConfig.status, STATUS_NORMAL),
          ))

        for (const v of value.reward_list) {
          const type = Number(v.type)
          const rewardValue = Number(v.reward_value)
          const num = Number(v.num)
          if (type === TYPE_ONE) {
            if (rewardValue < startNum || rewardValue > endNum) {
              throw new MonopolyAdminError(`活动玩法奖励修改失败,前进设置应是${startNum}-${endNum}之间的数字`)
            }
            if (value.grid_num + rewardValue > totalGrid) {
              throw new MonopolyAdminError(`活动玩法奖励修改失败,前进设置不能超过第${totalGrid}格`)
            }
            monopolyConfigData.push({
              monopolyId, gridNum: value.grid_num, type, value: rewardValue, num, createTime: now, updateTime: now,
            })
          } else if (type === TYPE_TWO) {
            if (rewardValue < startNum || rewardValue > endNum) {
              throw new MonopolyAdminError(`活动玩法奖励修改失败,后退设置应是${startNum}-${endNum}之间的数字`)
            }
            if (value.grid_num - rewardValue < 1) {
              throw new MonopolyAdminError('活动玩法奖励修改失败,后退设置不能超过第一格')
            }
            monopolyConfigData.push({
              monopolyId, gridNum: value.grid_num, type, value: rewardValue, num, createTime: now, updateTime: now,
            })
          } else if (type === TYPE_THREE || type === TYPE_FOUR || type === TYPE_NINE) {
            monopolyConfigData.push({
              monopolyId, gridNum: value.grid_num, type, value: yuanToFen(v.reward_value), num, createTime: now, updateTime: now,
            })
          } else if (type === TYPE_FIVE) {
            monopolyConfigData.push({
              monopolyId, gridNum: value.grid_num, type, value: rewardValue, num, createTime: now, updateTime: now,
            })
            goodsIds.push(rewardValue)
          } else {
            monopolyConfigData.push({
              monopolyId, gridNum: value.grid_num, type, value: rewardValue, num, createTime: now, updateTime: now,
            })
          }
        }
      }

      await updatePlayType(tx, { addGoodsIds: goodsIds, delGoodsIds }, now)

      if (isEdit) {
        for (const value of monopolyGrIdData) {
          const updated = await tx
            .update(mhMonopolyGrid)
            .set(value)
            .where(and(
              eq(mhMonopolyGrid.monopolyId, monopolyId),
              eq(mhMonopolyGrid.gridNum, value.gridNum),
            ))
            .returning({ id: mhMonopolyGrid.gridId })
          if (!updated.length) throw new MonopolyAdminError('活动玩法奖添加失败-格子修改异常')
        }
      } else {
        await tx.insert(mhMonopolyGrid).values(monopolyGrIdData)
      }

      if (monopolyConfigData.length) {
        await tx.insert(mhMonopolyGridConfig).values(monopolyConfigData)
      }

      const task = params.task ?? []
      if (task.length) {
        const existingTasks = await tx
          .select({ taskId: mhTask.taskId })
          .from(mhTask)
          .where(and(eq(mhTask.expandId, monopolyId), eq(mhTask.status, STATUS_NORMAL)))
        const taskList = existingTasks.map((t) => t.taskId)
        const taskList2: number[] = []

        for (const value of task) {
          const taskType = value.task_type
          let startDate: string | null = null
          let endDate: string | null = null
          if (taskType === TASK_TYPE_WEEK) {
            startDate = formatDateYmd(startTime)
            endDate = formatDateYmd(endTime)
          }
          const rewardList = value.reward_list
          // 每种 reward_type 只能有一种
          const checkRewardList = new Map(rewardList.map((r) => [Number(r.reward_type), r]))
          if (checkRewardList.size !== rewardList.length) {
            throw new MonopolyAdminError('每種類型的獎品只能有一種')
          }

          const taskPayload = {
            task_name: value.task_name,
            icon: value.icon,
            task_category: value.task_category,
            task_type: value.task_type,
            condition_type: value.condition_type,
            condition_value: value.condition_value,
            box_type: value.box_type,
            box_level: value.box_level,
            introduce: value.introduce ?? '',
            expand_id: monopolyId,
            start_date: startDate,
            end_date: endDate,
            is_release: IS_RELEASE_HIDE,
            reward_list: rewardList,
          }

          const taskId = value.task_id ?? 0
          if (isEdit) {
            if (taskId > 0) {
              const [taskModel] = await tx
                .select()
                .from(mhTask)
                .where(eq(mhTask.taskId, taskId))
                .limit(1)
              if (!taskModel || taskModel.status !== STATUS_NORMAL) {
                throw new MonopolyAdminError('數據不存在')
              }
              taskList2.push(taskId)
              await editTaskInTx(tx, taskId, taskPayload, now)
            } else {
              await addTaskInTx(tx, taskPayload, now)
            }
          } else {
            await addTaskInTx(tx, taskPayload, now)
          }
        }

        if (taskList.length > 0 && taskList2.length > 0) {
          const taskDiff = taskList.filter((id) => !taskList2.includes(id))
          if (taskDiff.length > 0) {
            await tx
              .update(mhTask)
              .set({ status: STATUS_DELETE, updateTime: now })
              .where(inArray(mhTask.taskId, taskDiff))
          }
        }
      }
    })
  } catch (e) {
    if (e instanceof MonopolyAdminError) throw e
    console.error('[editMonopoly]', e)
    throw new MonopolyAdminError(e instanceof Error ? e.message : '活动玩法修改失败')
  }
}

// 对齐 MonopolyService::getMonopolyGridDetail
export async function getMonopolyGridDetail(monopolyId: number) {
  const [monopoly] = await db
    .select({
      monopoly_id: mhMonopoly.monopolyId,
      title: mhMonopoly.title,
      start_time: mhMonopoly.startTime,
      end_time: mhMonopoly.endTime,
      is_loop: mhMonopoly.isLoop,
      introduce: mhMonopoly.introduce,
    })
    .from(mhMonopoly)
    .where(and(eq(mhMonopoly.status, STATUS_NORMAL), eq(mhMonopoly.monopolyId, monopolyId)))
    .limit(1)
  if (!monopoly) throw new MonopolyAdminError('系統繁忙，請刷新重試')

  const grids = await db
    .select({
      monopoly_id: mhMonopolyGrid.monopolyId,
      grid_num: mhMonopolyGrid.gridNum,
      cover_pic: mhMonopolyGrid.coverPic,
    })
    .from(mhMonopolyGrid)
    .where(eq(mhMonopolyGrid.monopolyId, monopolyId))

  if (!grids.length) throw new MonopolyAdminError('活動格子格式有誤，请聯繫管理員')

  const gridDetail = []
  for (const item of grids) {
    const rewards = await db
      .select({
        grid_num: mhMonopolyGridConfig.gridNum,
        type: mhMonopolyGridConfig.type,
        reward_value: mhMonopolyGridConfig.value,
        num: mhMonopolyGridConfig.num,
      })
      .from(mhMonopolyGridConfig)
      .where(and(
        eq(mhMonopolyGridConfig.monopolyId, item.monopoly_id),
        eq(mhMonopolyGridConfig.gridNum, item.grid_num),
        eq(mhMonopolyGridConfig.status, STATUS_NORMAL),
      ))

    const rewardList: Record<string, unknown>[] = []
    for (const v of rewards) {
      const row: Record<string, unknown> = {
        grid_num: v.grid_num,
        type: v.type,
        reward_value: v.reward_value,
        num: v.num,
      }
      if (v.type === TYPE_FIVE) {
        row.name = ''
        row.price = 0
        row.cost_price = 0
        row.recovery_price = 0
        row.cover_pic = ''
        const [goods] = await db
          .select({
            goodsId: mhGoods.goodsId,
            name: mhGoods.name,
            coverPic: mhGoods.coverPic,
            price: mhGoods.price,
            costPrice: mhGoods.costPrice,
            recoveryPrice: mhGoods.recoveryPrice,
            goodsType: mhGoods.goodsType,
          })
          .from(mhGoods)
          .where(eq(mhGoods.goodsId, v.reward_value))
          .limit(1)
        if (goods) {
          row.name = goods.name
          row.price = goods.price
          row.cost_price = goods.costPrice
          row.recovery_price = goods.recoveryPrice
          row.cover_pic = goods.coverPic
          row.goods_type = goods.goodsType
        }
      } else if (v.type === TYPE_SIX) {
        const [coupon] = await db
          .select({ name: mhCoupon.name })
          .from(mhCoupon)
          .where(eq(mhCoupon.couponId, v.reward_value))
          .limit(1)
        row.name = coupon?.name ?? ''
      }
      rewardList.push(row)
    }

    gridDetail.push({
      monopoly_id: item.monopoly_id,
      grid_num: item.grid_num,
      cover_pic: item.cover_pic,
      reward_list: rewardList,
    })
  }

  // getTaskByWhere 第二参 IS_RELEASE_SHOW=1 当作 isAll，不过滤 is_release
  const taskRows = await db
    .select({
      task_id: mhTask.taskId,
      task_name: mhTask.name,
      icon: mhTask.icon,
      task_category: mhTask.taskCategory,
      task_type: mhTask.taskType,
      condition_type: mhTask.conditionType,
      condition_value: mhTask.conditionValue,
      box_type: mhTask.boxType,
      box_level: mhTask.boxLevel,
      introduce: mhTask.introduce,
      start_date: mhTask.startDate,
      end_date: mhTask.endDate,
      is_release: mhTask.isRelease,
    })
    .from(mhTask)
    .where(and(eq(mhTask.expandId, monopolyId), eq(mhTask.status, STATUS_NORMAL)))

  const taskList: Record<string, unknown>[] = []
  for (const v of taskRows) {
    const row: Record<string, unknown> = {
      task_id: v.task_id,
      task_name: v.task_name,
      icon: v.icon,
      task_category: v.task_category,
      task_type: v.task_type,
      condition_type: v.condition_type,
      condition_value: v.condition_value,
      box_type: v.box_type,
      box_level: v.box_level,
      introduce: v.introduce,
      is_release: v.is_release,
    }
    if (v.task_type !== TASK_TYPE_DAY) {
      row.start_date = v.start_date
      row.end_date = v.end_date
    }
    const rewards = await db
      .select({
        reward_type: mhTaskReward.rewardType,
        reward_value: mhTaskReward.rewardValue,
        num: mhTaskReward.num,
      })
      .from(mhTaskReward)
      .where(and(eq(mhTaskReward.taskId, v.task_id), eq(mhTaskReward.status, STATUS_NORMAL)))
    row.reward_list = rewards
    taskList.push(row)
  }

  return {
    monopoly_id: monopoly.monopoly_id,
    title: monopoly.title,
    start_time: formatDateYmd(monopoly.start_time),
    end_time: formatDateYmd(monopoly.end_time),
    is_loop: monopoly.is_loop,
    introduce: monopoly.introduce,
    monopoly: gridDetail,
    task: taskList,
  }
}

// 对齐 MonopolyModel::getMonopolyList
export async function getMonopolyList(params: {
  title: string
  is_release: number | null
  status: number | null
  start_time: string
  end_time: string
  page: number
  limit: number
}) {
  const { page, limit } = params
  const whereParts: SQL[] = []
  if (params.title) whereParts.push(like(mhMonopoly.title, `%${params.title}%`))
  if (params.is_release != null) whereParts.push(eq(mhMonopoly.isRelease, params.is_release))
  if (params.status != null) whereParts.push(eq(mhMonopoly.status, params.status))
  if (params.start_time && params.end_time) {
    const startTs = toHongKongTimestamp(parseHongKongDatetimeLocal(`${params.start_time} 00:00:00`)!)
    const endTs = toHongKongTimestamp(parseHongKongDatetimeLocal(`${params.end_time} 23:59:59`)!)
    whereParts.push(sql`${mhMonopoly.startTime} >= ${startTs}::timestamptz`)
    whereParts.push(sql`${mhMonopoly.endTime} <= ${endTs}::timestamptz`)
  }
  const whereClause = whereParts.length ? and(...whereParts) : undefined

  const [countRow] = await db.select({ total: count() }).from(mhMonopoly).where(whereClause)
  const rows = await db
    .select({
      monopoly_id: mhMonopoly.monopolyId,
      title: mhMonopoly.title,
      start_time: mhMonopoly.startTime,
      end_time: mhMonopoly.endTime,
      is_release: mhMonopoly.isRelease,
      status: mhMonopoly.status,
    })
    .from(mhMonopoly)
    .where(whereClause)
    .orderBy(desc(mhMonopoly.monopolyId))
    .offset((page - 1) * limit)
    .limit(limit)

  return {
    total: Number(countRow?.total ?? 0),
    page,
    limit,
    list: rows.map((r) => ({
      monopoly_id: r.monopoly_id,
      title: r.title,
      start_time: formatTs(r.start_time),
      end_time: formatTs(r.end_time),
      is_release: r.is_release,
      status: r.status,
    })),
  }
}

// 对齐 MonopolyService::deleteMonopoly
export async function deleteMonopoly(monopolyId: number) {
  const [model] = await db
    .select()
    .from(mhMonopoly)
    .where(eq(mhMonopoly.monopolyId, monopolyId))
    .limit(1)
  if (!model) throw new MonopolyAdminError('大富翁未找到')

  const now = getHongKongNow()
  if (model.isRelease === IS_RELEASE_SHOW) {
    const st = parseDbTimestamp(model.startTime)
    const et = parseDbTimestamp(model.endTime)
    if (st && et && st <= now && et >= now) {
      throw new MonopolyAdminError('當前大富翁正在進行中，不能修改')
    }
  }

  try {
    await db.transaction(async (tx) => {
      const delGoodsRows = await tx
        .select({ value: mhMonopolyGridConfig.value })
        .from(mhMonopolyGridConfig)
        .where(and(
          eq(mhMonopolyGridConfig.status, STATUS_NORMAL),
          eq(mhMonopolyGridConfig.monopolyId, monopolyId),
          eq(mhMonopolyGridConfig.type, REWARD_TYPE_GOODS),
        ))
      const delGoodsIds = delGoodsRows.map((r) => r.value)

      await tx
        .update(mhMonopolyGridConfig)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(and(
          eq(mhMonopolyGridConfig.status, STATUS_NORMAL),
          eq(mhMonopolyGridConfig.monopolyId, monopolyId),
        ))

      const taskRows = await tx
        .select({ taskId: mhTask.taskId })
        .from(mhTask)
        .where(and(eq(mhTask.status, STATUS_NORMAL), eq(mhTask.expandId, monopolyId)))
      const taskIds = taskRows.map((t) => t.taskId)

      await updatePlayType(tx, { addGoodsIds: [], delGoodsIds }, now)

      if (taskIds.length > 0) {
        await tx
          .update(mhTask)
          .set({ status: STATUS_DELETE, updateTime: now })
          .where(and(eq(mhTask.status, STATUS_NORMAL), eq(mhTask.expandId, monopolyId)))
        await tx
          .update(mhTaskReward)
          .set({ status: STATUS_DELETE, updateTime: now })
          .where(and(inArray(mhTaskReward.taskId, taskIds), eq(mhTaskReward.status, STATUS_NORMAL)))
      }

      const updated = await tx
        .update(mhMonopoly)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhMonopoly.monopolyId, monopolyId))
        .returning({ monopolyId: mhMonopoly.monopolyId })
      if (!updated.length) throw new MonopolyAdminError('大富翁刪除失敗')
    })
  } catch (e) {
    if (e instanceof MonopolyAdminError) throw e
    console.error('[deleteMonopoly]', e)
    throw new MonopolyAdminError('大富翁刪除失敗')
  }
}

// 对齐 MonopolyController::releaseStatus（不做时间重叠校验）
export async function releaseStatus(monopolyId: number, isRelease: number) {
  const [model] = await db
    .select()
    .from(mhMonopoly)
    .where(eq(mhMonopoly.monopolyId, monopolyId))
    .limit(1)
  if (!model) throw new MonopolyAdminError('大富翁未找到')

  const now = getHongKongNow()
  // 只更新当前 is_release 为翻转前值的任务
  await db
    .update(mhTask)
    .set({ isRelease, updateTime: now })
    .where(and(
      eq(mhTask.expandId, monopolyId),
      eq(mhTask.isRelease, Math.abs(isRelease - 1)),
    ))

  const updated = await db
    .update(mhMonopoly)
    .set({ isRelease, updateTime: now })
    .where(eq(mhMonopoly.monopolyId, monopolyId))
    .returning({ monopolyId: mhMonopoly.monopolyId })
  if (!updated.length) throw new MonopolyAdminError('編輯失敗')
}

// 对齐 MonopolyService::getUserMonopoly
export async function getUserMonopoly(params: {
  monopoly_id: number
  page: number
  limit: number
  start_time: string
  end_time: string
  nickname: string
  phone: string
  code: string
  user_identity: number
}) {
  const { page, limit, monopoly_id: monopolyId } = params
  const whereParts: SQL[] = [eq(mhMonopolyUserGame.monopolyId, monopolyId)]
  if (params.nickname) whereParts.push(like(mhUser.nickname, `%${params.nickname}%`))
  if (params.phone) whereParts.push(eq(mhUser.phone, params.phone))
  if (params.code) whereParts.push(eq(mhUser.code, params.code))
  if (params.start_time && params.end_time) {
    whereParts.push(sql`${mhMonopolyUserGame.createTime} >= ${params.start_time}`)
    whereParts.push(sql`${mhMonopolyUserGame.createTime} <= ${params.end_time}`)
  }
  if (params.user_identity >= 0) {
    whereParts.push(eq(mhUser.userIdentity, params.user_identity))
  }
  whereParts.push(inArray(mhMonopolyLog.type, STAT_TYPES))
  const whereClause = and(...whereParts)

  const [countRow] = await db
    .select({ total: count() })
    .from(mhMonopolyUserGame)
    .leftJoin(mhMonopolyLog, eq(mhMonopolyLog.gameId, mhMonopolyUserGame.gameId))
    .leftJoin(mhUser, eq(mhUser.uid, mhMonopolyUserGame.uid))
    .where(whereClause)

  const rows = await db
    .select({
      monopoly_log_id: mhMonopolyLog.monopolyLogId,
      game_id: mhMonopolyUserGame.gameId,
      create_time: mhMonopolyUserGame.createTime,
      type: mhMonopolyLog.type,
      value: mhMonopolyLog.value,
      num: mhMonopolyLog.num,
      uid: mhUser.uid,
      nickname: mhUser.nickname,
      phone: mhUser.phone,
      code: mhUser.code,
    })
    .from(mhMonopolyUserGame)
    .leftJoin(mhMonopolyLog, eq(mhMonopolyLog.gameId, mhMonopolyUserGame.gameId))
    .leftJoin(mhUser, eq(mhUser.uid, mhMonopolyUserGame.uid))
    .where(whereClause)
    .orderBy(desc(mhMonopolyUserGame.gameId), desc(mhMonopolyUserGame.createTime))
    .offset((page - 1) * limit)
    .limit(limit)

  const list: Record<string, unknown>[] = []
  for (const row of rows) {
    const v: Record<string, unknown> = {
      monopoly_log_id: row.monopoly_log_id,
      game_id: row.game_id,
      create_time: formatTs(row.create_time),
      type: row.type,
      value: row.value,
      num: row.num,
      uid: row.uid,
      nickname: row.nickname,
      phone: row.phone,
      code: row.code,
    }
    if (row.type === TYPE_FIVE && row.value != null) {
      const [goods] = await db
        .select({
          goodsId: mhGoods.goodsId,
          name: mhGoods.name,
          price: mhGoods.price,
          recoveryPrice: mhGoods.recoveryPrice,
          costPrice: mhGoods.costPrice,
          coverPic: mhGoods.coverPic,
          goodsType: mhGoods.goodsType,
        })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, row.value))
        .limit(1)
      if (goods) {
        v.goods_id = goods.goodsId
        v.name = goods.name
        v.price = goods.price
        v.recovery_price = goods.recoveryPrice
        v.cost_price = goods.costPrice
        v.cover_pic = goods.coverPic
        v.goods_type = goods.goodsType
      }
    } else if (row.type === TYPE_SIX && row.value != null) {
      const [coupon] = await db
        .select({ name: mhCoupon.name })
        .from(mhCoupon)
        .where(eq(mhCoupon.couponId, row.value))
        .limit(1)
      if (coupon) v.name = coupon.name
    } else if (row.type === TYPE_EIGHT && row.value != null && row.uid != null) {
      const [boundless] = await db
        .select({
          boundlessId: mhBoundless.boundlessId,
          name: mhBoundless.name,
          price: mhBoundless.price,
          coverPic: mhBoundless.coverPic,
        })
        .from(mhBoundless)
        .where(eq(mhBoundless.boundlessId, row.value))
        .limit(1)
      if (boundless) {
        const [lottery] = await db
          .select({ lotteryNum: mhMonopolyLottery.lotteryNum })
          .from(mhMonopolyLottery)
          .where(and(
            eq(mhMonopolyLottery.uid, row.uid),
            eq(mhMonopolyLottery.monopolyId, monopolyId),
            eq(mhMonopolyLottery.activityId, row.value),
          ))
          .limit(1)
        v.activity_num = lottery?.lotteryNum ?? 0
        v.boundless_id = boundless.boundlessId
        v.name = boundless.name
        v.price = boundless.price
        v.cover_pic = boundless.coverPic
      }
    }
    list.push(v)
  }

  return { total: Number(countRow?.total ?? 0), page, limit, list }
}
