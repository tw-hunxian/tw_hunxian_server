import { and, eq, gt, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhPrizeBag, mhRoll, mhRollPrize } from '@/db/schema'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import {
  getHongKongNow,
  parseHongKongDatetimeLocal,
} from '@/lib/common/hong-kong-time'
import {
  ACTION_STATUS_NORMAL,
  ACTION_STATUS_ROLL,
  ATTR_TYPE_GOODS,
  IS_HOME_YES,
  IS_REJECT_PASS,
  IS_REJECT_YES,
  IS_RELEASE_HIDE,
  IS_RELEASE_SHOW,
  PRIZE_RETURN_BACK,
  RollAdminError,
  STATUS_DELETE,
  STATUS_NORMAL,
  STATUS_OPEN,
  type RollWriteParams,
  getHomeRollId,
  updateRollPlayType,
} from '@/lib/admin/roll-shared'

export { RollAdminError }

function parseTimes(params: RollWriteParams) {
  const startTime = parseHongKongDatetimeLocal(params.start_time)
  const endTime = parseHongKongDatetimeLocal(params.end_time)
  if (!startTime || !endTime) throw new RollAdminError('时间有误，请重新选择')
  return { startTime, endTime }
}

// 对齐 RollModel::addRoll
export async function addRoll(params: RollWriteParams, adminId: number): Promise<void> {
  const now = getHongKongNow()
  const { startTime, endTime } = parseTimes(params)

  if (params.is_home === IS_HOME_YES && (await getHomeRollId())) {
    throw new RollAdminError('首页ROLL房已存在')
  }

  try {
    await db.transaction(async (tx) => {
      const [roll] = await tx
        .insert(mhRoll)
        .values({
          title: params.title,
          introduce: params.introduce,
          startTime,
          endTime,
          coverPic: params.cover_pic,
          insidePic: params.inside_pic,
          attrType: params.attr_type,
          attrValue: params.attr_value,
          isHome: params.is_home,
          isOfficial: 1,
          isReject: IS_REJECT_PASS,
          adminId,
          createTime: now,
          updateTime: now,
        })
        .returning({ rollId: mhRoll.rollId })
      if (!roll) throw new Error('roll_save_fail')

      const addGoodsIds: number[] = []
      if (params.prizes.length) {
        await tx.insert(mhRollPrize).values(
          params.prizes.map((v) => {
            if (v.attr_type === ATTR_TYPE_GOODS) addGoodsIds.push(v.attr_value)
            return {
              rollId: roll.rollId,
              prizeLevel: v.prize_level,
              attrType: v.attr_type,
              attrValue: v.attr_value,
              num: v.num,
              createTime: now,
              updateTime: now,
            }
          }),
        )
      }

      await updateRollPlayType(tx, { addGoodsIds, delGoodsIds: [] }, now)
    })
  } catch (e) {
    if (e instanceof RollAdminError) throw e
    console.error('[roll/add]', e)
    throw new RollAdminError('失败')
  }
}

// 对齐 RollModel::editRoll + Controller 前置校验
export async function editRoll(
  params: RollWriteParams & { roll_id: number, is_official: number },
  adminId: number,
): Promise<void> {
  const [first] = await db
    .select()
    .from(mhRoll)
    .where(and(eq(mhRoll.rollId, params.roll_id), eq(mhRoll.status, STATUS_NORMAL)))
    .limit(1)
  if (!first) throw new RollAdminError('数据不存在')
  if (first.isRelease === IS_RELEASE_SHOW) throw new RollAdminError('已上架不能修改')
  if (first.isOpen === STATUS_OPEN) throw new RollAdminError('已开奖不能修改')

  const homeRollId = await getHomeRollId()
  if (params.is_home === IS_HOME_YES && homeRollId && homeRollId !== params.roll_id) {
    throw new RollAdminError('首页ROLL房已存在')
  }

  const now = getHongKongNow()
  const { startTime, endTime } = parseTimes(params)

  try {
    await db.transaction(async (tx) => {
      // 对齐 PHP：编辑也会写 create_time
      await tx
        .update(mhRoll)
        .set({
          title: params.title,
          introduce: params.introduce,
          startTime,
          endTime,
          coverPic: params.cover_pic,
          insidePic: params.inside_pic,
          attrType: params.attr_type,
          attrValue: params.attr_value,
          isHome: params.is_home,
          adminId,
          createTime: now,
          updateTime: now,
        })
        .where(eq(mhRoll.rollId, params.roll_id))

      // 仅官方房更新奖品 + play_type
      if (params.is_official) {
        const oldPrizes = await tx
          .select({ attrValue: mhRollPrize.attrValue })
          .from(mhRollPrize)
          .where(and(
            eq(mhRollPrize.rollId, params.roll_id),
            eq(mhRollPrize.attrType, ATTR_TYPE_GOODS),
          ))
        const delGoodsIds = oldPrizes.map((p) => p.attrValue)
        const addGoodsIds: number[] = []

        await tx.delete(mhRollPrize).where(eq(mhRollPrize.rollId, params.roll_id))
        if (params.prizes.length) {
          await tx.insert(mhRollPrize).values(
            params.prizes.map((v) => {
              if (v.attr_type === ATTR_TYPE_GOODS) addGoodsIds.push(v.attr_value)
              return {
                rollId: params.roll_id,
                prizeLevel: v.prize_level,
                attrType: v.attr_type,
                attrValue: v.attr_value,
                num: v.num,
                createTime: now,
                updateTime: now,
              }
            }),
          )
        }
        await updateRollPlayType(tx, { addGoodsIds, delGoodsIds }, now)
      }
    })
  } catch (e) {
    if (e instanceof RollAdminError) throw e
    console.error('[roll/edit]', e)
    throw new RollAdminError('失败')
  }
}

// 对齐 RollController::isReleaseRoll
export async function isReleaseRoll(rollId: number, isRelease: number): Promise<void> {
  const [first] = await db.select().from(mhRoll).where(eq(mhRoll.rollId, rollId)).limit(1)
  if (!first) throw new RollAdminError('数据不存在')

  const homeRoomId = await getHomeRollId()
  if (first.isHome === IS_HOME_YES && homeRoomId && homeRoomId !== rollId) {
    throw new RollAdminError('首页ROLL房已存在')
  }

  const now = getHongKongNow()
  const [updated] = await db
    .update(mhRoll)
    .set({ isRelease, updateTime: now })
    .where(eq(mhRoll.rollId, rollId))
    .returning({ rollId: mhRoll.rollId })
  if (!updated) throw new RollAdminError('操作失败')
}

// 对齐 RollController::isStatusRoll（软删；奖品物理删逻辑已注释，不迁）
export async function isStatusRoll(rollId: number): Promise<void> {
  const [first] = await db.select().from(mhRoll).where(eq(mhRoll.rollId, rollId)).limit(1)
  if (!first) throw new RollAdminError('数据不存在')
  if (first.isOpen !== STATUS_OPEN) throw new RollAdminError('未开奖不能删除')

  const now = getHongKongNow()
  const [updated] = await db
    .update(mhRoll)
    .set({ status: STATUS_DELETE, updateTime: now })
    .where(eq(mhRoll.rollId, rollId))
    .returning({ rollId: mhRoll.rollId })
  if (!updated) throw new RollAdminError('操作失败')
}

// 对齐 RollController::rollReject
export async function rollReject(rollId: number, action: number): Promise<void> {
  const [first] = await db
    .select()
    .from(mhRoll)
    .where(and(
      eq(mhRoll.rollId, rollId),
      eq(mhRoll.status, STATUS_NORMAL),
      gt(mhRoll.uid, 0),
    ))
    .limit(1)
  if (!first) throw new RollAdminError('数据不存在')
  if (first.isReject) throw new RollAdminError('已审核') // is_reject 非 0 即已审核

  // 对齐 getAdminGlobalLockKey + RedisTool::block($key, 1)
  const redis = getRedis()
  if (redis.status === 'wait') await redis.connect().catch(() => undefined)
  const lockKey = buildRedisKey(`admin:submit:limit:roll_reject:${rollId}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 1)
  else throw new RollAdminError('操作频繁，请稍后重试')

  const now = getHongKongNow()
  try {
    await db.transaction(async (tx) => {
      let nextRelease = first.isRelease
      let prizeReturn = first.prizeReturn
      if (action === IS_REJECT_YES) {
        nextRelease = IS_RELEASE_HIDE
        prizeReturn = PRIZE_RETURN_BACK
      } else {
        nextRelease = IS_RELEASE_SHOW
        const homeRollId = await getHomeRollId(tx)
        if (first.isHome === IS_HOME_YES && homeRollId && rollId !== homeRollId) {
          throw new RollAdminError('首页ROLL房已存在')
        }
      }

      const [saved] = await tx
        .update(mhRoll)
        .set({
          isRelease: nextRelease,
          prizeReturn,
          isReject: action,
          updateTime: now,
        })
        .where(eq(mhRoll.rollId, rollId))
        .returning({ rollId: mhRoll.rollId })
      if (!saved) throw new RollAdminError('驳回失败')

      // action=1 驳回：赏袋 ROLL 占用商品退回正常
      if (action === IS_REJECT_YES) {
        const rollPrize = await tx
          .select({ attrValue: mhRollPrize.attrValue, num: mhRollPrize.num })
          .from(mhRollPrize)
          .where(eq(mhRollPrize.rollId, rollId))

        for (const prize of rollPrize) {
          const prizeList = await tx
            .select({ prizeBagId: mhPrizeBag.prizeBagId })
            .from(mhPrizeBag)
            .where(and(
              eq(mhPrizeBag.uid, first.uid),
              eq(mhPrizeBag.goodsId, prize.attrValue),
              eq(mhPrizeBag.actionStatus, ACTION_STATUS_ROLL),
            ))
            .limit(prize.num)

          if (prizeList.length !== prize.num) {
            throw new RollAdminError('赏袋商品数量有误')
          }

          const prizeBagIds = prizeList.map((p) => p.prizeBagId)
          const updated = await tx
            .update(mhPrizeBag)
            .set({ actionStatus: ACTION_STATUS_NORMAL, actionTime: now })
            .where(and(
              inArray(mhPrizeBag.prizeBagId, prizeBagIds),
              eq(mhPrizeBag.uid, first.uid),
              eq(mhPrizeBag.goodsId, prize.attrValue),
              eq(mhPrizeBag.actionStatus, ACTION_STATUS_ROLL),
            ))
            .returning({ id: mhPrizeBag.prizeBagId })

          if (!updated.length || updated.length !== prize.num) {
            throw new RollAdminError('赏袋商品状态更新失败')
          }
        }
      }
    })
  } catch (e) {
    if (e instanceof RollAdminError) throw e
    console.error('[roll/reject]', e)
    throw new RollAdminError(e instanceof Error ? e.message : '失败')
  }
}

// 对齐 RollService::copy + Controller::rollCopy
export async function rollCopy(rollId: number, adminId: number): Promise<void> {
  const [rollModel] = await db.select().from(mhRoll).where(eq(mhRoll.rollId, rollId)).limit(1)
  if (!rollModel) throw new RollAdminError('数据不存在')
  if (rollModel.isOfficial !== 1) throw new RollAdminError('非法操作')

  const copyAdminId = rollModel.adminId ? rollModel.adminId : adminId
  const now = getHongKongNow()

  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhRoll)
        .values({
          title: rollModel.title,
          introduce: rollModel.introduce,
          startTime: rollModel.startTime,
          endTime: rollModel.endTime,
          coverPic: rollModel.coverPic,
          insidePic: rollModel.insidePic,
          attrType: rollModel.attrType,
          attrValue: rollModel.attrValue,
          isHome: rollModel.isHome,
          isOfficial: 1,
          isReject: IS_REJECT_PASS,
          adminId: copyAdminId,
          createTime: now,
          updateTime: now,
        })
        .returning({ rollId: mhRoll.rollId })
      if (!model) throw new Error('Roll房保存失败')

      const prizeList = await tx
        .select({
          attrType: mhRollPrize.attrType,
          attrValue: mhRollPrize.attrValue,
          prizeLevel: mhRollPrize.prizeLevel,
          num: mhRollPrize.num,
          weigh: mhRollPrize.weigh,
        })
        .from(mhRollPrize)
        .where(eq(mhRollPrize.rollId, rollId))

      if (prizeList.length) {
        await tx.insert(mhRollPrize).values(
          prizeList.map((v) => ({
            rollId: model.rollId,
            attrType: v.attrType,
            attrValue: v.attrValue,
            prizeLevel: v.prizeLevel,
            num: v.num,
            weigh: v.weigh,
            createTime: now,
          })),
        )
      }
    })
  } catch (e) {
    if (e instanceof RollAdminError) throw e
    console.error('[roll/copy]', e)
    throw new RollAdminError('失败')
  }
}

// 供 getUserJoinRoll 校验房间存在
export async function assertRollExists(rollId: number): Promise<void> {
  const [first] = await db
    .select({ rollId: mhRoll.rollId })
    .from(mhRoll)
    .where(eq(mhRoll.rollId, rollId))
    .limit(1)
  if (!first) throw new RollAdminError('数据不存在')
}
