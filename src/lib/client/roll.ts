import 'server-only'
import { and, count, countDistinct, desc, eq, gte, inArray, lte, sql, sum } from 'drizzle-orm'
import { db } from '@/db'
import { mhCoupon, mhGoods, mhJoinRoll, mhOrder, mhRoll, mhRollPrize, mhUser } from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { fenToYuan, getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import { getHongKongNow } from '@/lib/common/hong-kong-time'

const ROLL_STATUS_DELETE = 1
const ROLL_IS_RELEASE_SHOW = 1
const ROLL_IS_OPEN = 1
const PRIZE_ATTR_GOODS = 1
const PRIZE_ATTR_COUPON = 2
const ATTR_TYPE_PASSWORD = 1
const ORDER_IS_PAY_YES = 1
// 流水计入的玩法 source_id，与旧 OrderModel whereIn 一致（不含商城 3 / 大富翁 10 等）
const FLOW_SOURCE_IDS = [1, 2, 4, 5, 6, 7, 8, 9]
const CODE_CHARS = 'AaBbCcDdEeFfGgHhIiJjKkLlMmNnOoPpQqRrSsTtUuVvWwXxYyZz0123456789'

function formatHongKongTime(date: Date | null): string {
  if (!date) return ''
  return date.toLocaleString('sv-SE', { timeZone: 'Asia/Hong_Kong' })
}

export class RollDetailError extends Error {
  constructor(message: string) {
    super(message)
  }
}

// 1:1 迁移自 RollPrizeModel::getAllPrizeList（商品块 + 优惠券块，各自按 weigh 降序）
async function getAllPrizeList(rollId: number) {
  const goodsRows = await db
    .select({
      goods_id: mhGoods.goodsId,
      name: mhGoods.name,
      cover_pic: mhGoods.coverPic,
      cost_price: mhGoods.costPrice,
      recovery_price: mhGoods.recoveryPrice,
      is_presale: mhGoods.isPresale,
      attr_type: mhRollPrize.attrType,
      num: mhRollPrize.num,
    })
    .from(mhRollPrize)
    .leftJoin(mhGoods, eq(mhGoods.goodsId, mhRollPrize.attrValue))
    .where(and(eq(mhRollPrize.rollId, rollId), eq(mhRollPrize.attrType, PRIZE_ATTR_GOODS)))
    .orderBy(desc(mhRollPrize.weigh))

  const couponRows = await db
    .select({
      name: mhCoupon.name,
      attr_type: mhRollPrize.attrType,
      num: mhRollPrize.num,
    })
    .from(mhRollPrize)
    .leftJoin(mhCoupon, eq(mhCoupon.couponId, mhRollPrize.attrValue))
    .where(and(eq(mhRollPrize.rollId, rollId), eq(mhRollPrize.attrType, PRIZE_ATTR_COUPON)))
    .orderBy(desc(mhRollPrize.weigh))

  return [
    ...goodsRows.map(row => ({
      goods_id: row.goods_id ?? 0,
      name: row.name ?? '',
      cover_pic: row.cover_pic ?? '',
      cost_price: Number(row.cost_price ?? 0),
      recovery_price: Number(row.recovery_price ?? 0),
      is_presale: Number(row.is_presale ?? 0),
      goods_type: 0, // 现库 mh_goods 未迁 goods_type，占位与旧 UNION 字段对齐
      attr_type: Number(row.attr_type),
      num: Number(row.num),
    })),
    ...couponRows.map(row => ({
      goods_id: 0,
      name: row.name ?? '',
      cover_pic: '',
      cost_price: 0,
      recovery_price: 0,
      is_presale: 0,
      goods_type: 0,
      attr_type: Number(row.attr_type),
      num: Number(row.num),
    })),
  ]
}

// GET detail：对齐 RollController::detail（不含 join）
export async function getRollDetail(uid: number, rollId: number) {
  const [roll] = await db
    .select()
    .from(mhRoll)
    .where(eq(mhRoll.rollId, rollId))
    .limit(1)

  const now = getHongKongNow()
  // 非房主看不到已删除房间
  if (!roll || (uid !== roll.uid && roll.status === ROLL_STATUS_DELETE)) {
    throw new RollDetailError('活動未找到')
  }
  if (uid !== roll.uid && roll.isRelease !== ROLL_IS_RELEASE_SHOW) {
    throw new RollDetailError('活動未上架')
  }
  // 非房主不能在开始前查看（与旧 activity_not_begin 一致）
  if (uid !== roll.uid && roll.startTime && roll.startTime > now) {
    throw new RollDetailError('活動未開始')
  }

  const rawPrizes = await getAllPrizeList(rollId)
  if (rawPrizes.length === 0) {
    throw new RollDetailError('roll房商品已售罄')
  }

  const domain = await getSourceDomainName()
  let prizeNum = 0
  let totalCostPrice = 0
  let totalRecoveryPrice = 0
  const prizeList = rawPrizes.map((value) => {
    prizeNum += value.num
    if (value.attr_type === PRIZE_ATTR_GOODS) {
      totalCostPrice += value.cost_price * value.num
      totalRecoveryPrice += value.recovery_price * value.num
      return {
        ...value,
        cover_pic: getFullPath(value.cover_pic, domain),
        cost_price: fenToYuan(value.cost_price),
        recovery_price: fenToYuan(value.recovery_price),
      }
    }
    return {
      ...value,
      cost_price: fenToYuan(0),
      recovery_price: fenToYuan(0),
    }
  })

  let action = 0
  if (roll.startTime && roll.startTime > now) action = 0
  else if (roll.startTime && roll.endTime && roll.startTime < now && roll.endTime > now) action = 1
  else if (roll.endTime && roll.endTime < now) action = 2

  const [userJoin] = await db
    .select({ join_roll_id: mhJoinRoll.joinRollId })
    .from(mhJoinRoll)
    .where(and(eq(mhJoinRoll.uid, uid), eq(mhJoinRoll.rollId, rollId)))
    .limit(1)

  const [joinCountRow] = await db
    .select({ c: countDistinct(mhJoinRoll.uid) })
    .from(mhJoinRoll)
    .where(eq(mhJoinRoll.rollId, rollId))

  const topRows = await db
    .select({
      uid: mhJoinRoll.uid,
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
      c: sql<number>`count(${mhJoinRoll.uid})`.mapWith(Number),
    })
    .from(mhJoinRoll)
    .leftJoin(mhUser, eq(mhUser.uid, mhJoinRoll.uid))
    .where(eq(mhJoinRoll.rollId, rollId))
    .groupBy(mhJoinRoll.uid, mhUser.nickname, mhUser.avatar)
    .orderBy(desc(sql`count(${mhJoinRoll.uid})`))
    .limit(10)

  let nickname = ''
  let avatar = ''
  if (roll.isOfficial === 0) {
    const [owner] = await db
      .select({ nickname: mhUser.nickname, avatar: mhUser.avatar })
      .from(mhUser)
      .where(eq(mhUser.uid, roll.uid))
      .limit(1)
    nickname = owner?.nickname ?? ''
    avatar = getFullPath(owner?.avatar, domain)
  }

  // 刻意不返回 attr_value（密码/流水门槛），与旧 unset($rollData->attr_value) 一致
  return {
    roll_id: roll.rollId,
    uid: roll.uid,
    title: roll.title,
    cover_pic: getFullPath(roll.coverPic, domain),
    inside_pic: getFullPath(roll.insidePic, domain),
    start_time: formatHongKongTime(roll.startTime),
    end_time: formatHongKongTime(roll.endTime),
    attr_type: roll.attrType,
    introduce: roll.introduce,
    explain: roll.explain,
    is_official: roll.isOfficial,
    is_open: roll.isOpen,
    is_release: roll.isRelease,
    is_home: roll.isHome,
    is_reject: roll.isReject,
    weigh: roll.weigh,
    open_time: roll.openTime ? formatHongKongTime(roll.openTime) : null,
    prize_return: roll.prizeReturn,
    status: roll.status,
    create_time: formatHongKongTime(roll.createTime),
    update_time: formatHongKongTime(roll.updateTime),
    action,
    prize_list: prizeList,
    my_roll: uid === roll.uid ? 1 : 0,
    is_join: userJoin ? 1 : 0,
    join_num: Number(joinCountRow?.c ?? 0),
    prize_num: prizeNum,
    total_cost_price: fenToYuan(totalCostPrice),
    total_recovery_price: fenToYuan(totalRecoveryPrice),
    top_list: topRows.map(item => ({
      uid: item.uid,
      nickname: item.nickname ?? '',
      avatar: getFullPath(item.avatar, domain),
      c: item.c,
    })),
    nickname,
    avatar,
  }
}

function generateJoinCode(length = 10): string {
  let code = ''
  for (let i = 0; i < length; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]!
  }
  return code
}

async function generateUniqueJoinCode(): Promise<string> {
  while (true) {
    const code = generateJoinCode()
    const [exists] = await db
      .select({ id: mhJoinRoll.joinRollId })
      .from(mhJoinRoll)
      .where(eq(mhJoinRoll.code, code))
      .limit(1)
    if (!exists) return code
  }
}

export class RollJoinError extends Error {
  constructor(message: string) {
    super(message)
  }
}

// POST join：1:1 迁移自 RollController::join
export async function joinRoll(uid: number, rollId: number, password = '') {
  const isShowOpenRoll = Number(await getConfigValue('is_show_open_roll', '0'))
  if (!isShowOpenRoll) throw new RollJoinError('系統繁忙，請稍後重試。800000')

  const [roll] = await db.select().from(mhRoll).where(eq(mhRoll.rollId, rollId)).limit(1)
  const now = getHongKongNow()
  if (!roll || roll.status === ROLL_STATUS_DELETE) throw new RollJoinError('活動未找到')
  if (roll.isRelease !== ROLL_IS_RELEASE_SHOW) throw new RollJoinError('活動未上架')
  if (roll.startTime && roll.startTime > now) throw new RollJoinError('活動未開始')
  if (roll.endTime && roll.endTime < now) throw new RollJoinError('活動已結束')
  if (roll.isOpen === ROLL_IS_OPEN) throw new RollJoinError('已開獎，無法加入')
  if (uid === roll.uid) throw new RollJoinError('無法加入自己創建的活動')

  const redis = getRedis()
  if (roll.attrType === ATTR_TYPE_PASSWORD) {
    const pwdKey = buildRedisKey(`join_roll_password_${uid}`)
    const limitNum = Number((await redis.get(pwdKey)) ?? 0)
    if (limitNum >= 3) throw new RollJoinError('密碼頻繁錯誤，賬號已被限制15分鐘後重試')
    if (roll.attrValue !== password) {
      // 对齐旧 RedisTool::incr($key, 15*60)：自增并刷新 15 分钟过期
      await redis.incr(pwdKey)
      await redis.expire(pwdKey, 60 * 15)
      throw new RollJoinError('活動密碼錯誤')
    }
  }
  else {
    // attr_type≠1 走流水校验（含无门槛 attr_type=0，门槛为 0 时恒过）
    const payConds = [
      eq(mhOrder.uid, uid),
      eq(mhOrder.isPay, ORDER_IS_PAY_YES),
      inArray(mhOrder.sourceId, FLOW_SOURCE_IDS),
    ]
    if (roll.startTime) payConds.push(gte(mhOrder.payTime, roll.startTime))
    if (roll.endTime) payConds.push(lte(mhOrder.payTime, roll.endTime))
    const [payRow] = await db
      .select({ total: sum(mhOrder.realPrice) })
      .from(mhOrder)
      .where(and(...payConds))
    const totalPayPrice = Number(payRow?.total ?? 0)
    const needFen = yuanToFen(roll.attrValue)
    if (totalPayPrice < needFen) {
      throw new RollJoinError(`流水未達到${roll.attrValue}, 暫不可參加`)
    }
  }

  // 对齐旧 getUserGlobalLockKey + block($key, 1)
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 1)
  else throw new RollJoinError('操作頻繁，請稍後重試')

  const [joined] = await db
    .select({ id: mhJoinRoll.joinRollId })
    .from(mhJoinRoll)
    .where(and(eq(mhJoinRoll.uid, uid), eq(mhJoinRoll.rollId, rollId)))
    .limit(1)
  if (joined) throw new RollJoinError('你已參加活動，請快去邀請好友吧')

  const code = await generateUniqueJoinCode()
  try {
    await db.insert(mhJoinRoll).values({
      uid,
      rollId,
      code,
      createTime: now,
    })
  }
  catch {
    throw new RollJoinError('參與失敗,請稍後重試')
  }

  return '參與成功'
}

type WinningPrizeItem = {
  roll_prize_id: number
  name: string
  cover_pic: string
  attr_type: number
}

// 对齐 RollService::winningRecordHandle
async function attachWinningPrizeList<T extends { winning_data?: string | null, avatar?: string | null }>(
  list: T[],
  domain: string,
): Promise<(T & { winning_prize_list: WinningPrizeItem[], avatar?: string })[]> {
  const result: (T & { winning_prize_list: WinningPrizeItem[], avatar?: string })[] = []
  for (const val of list) {
    const avatar = val.avatar !== undefined ? getFullPath(val.avatar, domain) : undefined
    let winningData: { roll_prize_id: number }[] = []
    try {
      winningData = val.winning_data ? JSON.parse(val.winning_data) as { roll_prize_id: number }[] : []
    }
    catch {
      winningData = []
    }
    const winningPrizeList: WinningPrizeItem[] = []
    for (const item of winningData) {
      const [rollPrize] = await db
        .select()
        .from(mhRollPrize)
        .where(eq(mhRollPrize.rollPrizeId, item.roll_prize_id))
        .limit(1)
      if (!rollPrize) continue
      if (rollPrize.attrType === PRIZE_ATTR_GOODS) {
        const [goods] = await db
          .select({ name: mhGoods.name, cover_pic: mhGoods.coverPic })
          .from(mhGoods)
          .where(eq(mhGoods.goodsId, rollPrize.attrValue))
          .limit(1)
        winningPrizeList.push({
          roll_prize_id: item.roll_prize_id,
          name: goods?.name ?? '',
          cover_pic: getFullPath(goods?.cover_pic, domain),
          attr_type: rollPrize.attrType,
        })
      }
      else {
        const [coupon] = await db
          .select({ name: mhCoupon.name })
          .from(mhCoupon)
          .where(eq(mhCoupon.couponId, rollPrize.attrValue))
          .limit(1)
        winningPrizeList.push({
          roll_prize_id: item.roll_prize_id,
          name: coupon?.name ?? '',
          cover_pic: '',
          attr_type: rollPrize.attrType,
        })
      }
    }
    result.push({
      ...val,
      ...(avatar !== undefined ? { avatar } : {}),
      winning_prize_list: winningPrizeList,
    })
  }
  return result
}

// GET myCodeList：对齐 JoinRollModel::getMyCodeList + winningRecordHandle
export async function getMyCodeList(uid: number, rollId: number, page: number, pageSize: number, action: number) {
  const conds = [eq(mhJoinRoll.uid, uid), eq(mhJoinRoll.rollId, rollId)]
  if (action === 1) conds.push(eq(mhJoinRoll.isWinning, 1))

  const [totalRow] = await db.select({ c: count() }).from(mhJoinRoll).where(and(...conds))
  const rows = await db
    .select({
      title: mhRoll.title,
      is_winning: mhJoinRoll.isWinning,
      winning_data: mhJoinRoll.winningData,
      code: mhJoinRoll.code,
      createTime: mhJoinRoll.createTime,
    })
    .from(mhJoinRoll)
    .leftJoin(mhRoll, eq(mhRoll.rollId, mhJoinRoll.rollId))
    .where(and(...conds))
    .orderBy(desc(mhJoinRoll.createTime))
    .limit(pageSize)
    .offset(pageSize * (page - 1))

  const domain = await getSourceDomainName()
  const list = await attachWinningPrizeList(
    rows.map(row => ({
      title: row.title ?? '',
      is_winning: row.is_winning,
      winning_data: row.winning_data,
      code: row.code,
      create_time: formatHongKongTime(row.createTime),
    })),
    domain,
  )

  return { page, page_size: pageSize, total: Number(totalRow?.c ?? 0), list }
}

// GET allJoinRecord：对齐 getClientAllJoinRecord
export async function getAllJoinRecord(rollId: number, page: number, pageSize: number) {
  const [totalRow] = await db
    .select({ c: count() })
    .from(mhJoinRoll)
    .where(eq(mhJoinRoll.rollId, rollId))

  const rows = await db
    .select({
      code_num: sql<number>`count(${mhJoinRoll.uid})`.mapWith(Number),
      winning_data: sql<string>`max(${mhJoinRoll.winningData})`,
      winning_time: sql<Date | null>`max(${mhJoinRoll.winningTime})`,
      code: sql<string>`max(${mhJoinRoll.code})`,
      create_time: sql<Date | null>`max(${mhJoinRoll.createTime})`,
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
      uid: mhJoinRoll.uid,
    })
    .from(mhJoinRoll)
    .leftJoin(mhUser, eq(mhUser.uid, mhJoinRoll.uid))
    .where(eq(mhJoinRoll.rollId, rollId))
    .groupBy(mhJoinRoll.uid, mhUser.nickname, mhUser.avatar)
    .orderBy(desc(sql`count(${mhJoinRoll.uid})`), desc(sql`max(${mhJoinRoll.createTime})`))
    .limit(pageSize)
    .offset(pageSize * (page - 1))

  const domain = await getSourceDomainName()
  return {
    page,
    page_size: pageSize,
    total: Number(totalRow?.c ?? 0),
    list: rows.map(item => ({
      uid: item.uid,
      nickname: item.nickname ?? '',
      avatar: getFullPath(item.avatar, domain),
      code_num: item.code_num,
      code: item.code ?? '',
      create_time: formatHongKongTime(item.create_time),
      winning_time: formatHongKongTime(item.winning_time),
      winning_data: item.winning_data ?? '',
    })),
  }
}

// GET winningRecord：对齐 getClientWinningRecord + winningRecordHandle（本房中奖用户）
export async function getWinningRecord(uid: number, rollId: number, page: number, pageSize: number) {
  const conds = [eq(mhJoinRoll.isWinning, 1)]
  if (rollId > 0) conds.push(eq(mhJoinRoll.rollId, rollId))
  else conds.push(eq(mhJoinRoll.uid, uid))

  const [totalRow] = await db.select({ c: count() }).from(mhJoinRoll).where(and(...conds))
  const rows = await db
    .select({
      winning_data: mhJoinRoll.winningData,
      winningTime: mhJoinRoll.winningTime,
      code: mhJoinRoll.code,
      createTime: mhJoinRoll.createTime,
      nickname: mhUser.nickname,
      avatar: mhUser.avatar,
    })
    .from(mhJoinRoll)
    .leftJoin(mhUser, eq(mhUser.uid, mhJoinRoll.uid))
    .where(and(...conds))
    .orderBy(desc(mhJoinRoll.createTime))
    .limit(pageSize)
    .offset(pageSize * (page - 1))

  const domain = await getSourceDomainName()
  const list = await attachWinningPrizeList(
    rows.map(row => ({
      winning_data: row.winning_data,
      winning_time: formatHongKongTime(row.winningTime),
      code: row.code,
      create_time: formatHongKongTime(row.createTime),
      nickname: row.nickname ?? '',
      avatar: row.avatar,
    })),
    domain,
  )

  return { page, page_size: pageSize, total: Number(totalRow?.c ?? 0), list }
}
