import 'server-only'
import { and, count, countDistinct, desc, eq, gte, inArray, like, lte, ne, or, sql, sum } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhCoupon,
  mhGoods,
  mhJoinRoll,
  mhOrder,
  mhPrizeBag,
  mhRoll,
  mhRollLimit,
  mhRollPrize,
  mhUser,
} from '@/db/schema'
import { getConfigValue } from '@/lib/client/boxes'
import { fenToYuan, getFullPath, getSourceDomainName, yuanToFen } from '@/lib/client/format'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import {
  dbTimestampGte,
  dbTimestampLte,
  getHongKongDateString,
  getHongKongNow,
  parseHongKongDatetimeLocal,
  toHongKongTimestamp,
} from '@/lib/common/hong-kong-time'

const ROLL_STATUS_NORMAL = 0
const ROLL_STATUS_DELETE = 1
const ROLL_IS_RELEASE_SHOW = 1
const ROLL_IS_RELEASE_HIDE = 0
const ROLL_IS_OPEN = 1
const ROLL_IS_REJECT_AUDIT = 0
const ROLL_IS_REJECT_YES = 1
const ROLL_IS_REJECT_PASS = 2
const PRIZE_ATTR_GOODS = 1
const PRIZE_ATTR_COUPON = 2
const ATTR_TYPE_PASSWORD = 1
const ORDER_IS_PAY_YES = 1
const BAG_ACTION_NORMAL = 0
const BAG_ACTION_GOODSBOX = 7
const BAG_ACTION_ROLL = 10 // 创建 ROLL 房占用
// 流水计入的玩法 source_id，与旧 OrderModel whereIn 一致（不含商城 3 / 大富翁 10 等）
const FLOW_SOURCE_IDS = [1, 2, 4, 5, 6, 7, 8, 9]
const CODE_CHARS = 'AaBbCcDdEeFfGgHhIiJjKkLlMmNnOoPpQqRrSsTtUuVvWwXxYyZz0123456789'

// 对齐旧 validatePassword：4–10 位字母数字（前端另有 6–30 提示，提交仍以后端为准）
function validateRollPassword(password: string): boolean {
  return /^[a-zA-Z\d]{4,10}$/.test(password)
}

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

// GET lists：1:1 迁移自 RollController::lists + RollModel::getClientRollList + RollService::listsHandle
export async function getRollLists(
  uid: number,
  page: number,
  pageSize: number,
  action: number,
  keyword: string,
) {
  const isShowOpenRoll = Number(await getConfigValue('is_show_open_roll', '0'))
  if (!isShowOpenRoll) return { total: 0, list: [] as const }

  const now = getHongKongNow()
  const conds = [
    eq(mhRoll.isRelease, ROLL_IS_RELEASE_SHOW),
    eq(mhRoll.isReject, ROLL_IS_REJECT_PASS),
    eq(mhRoll.status, ROLL_STATUS_NORMAL),
  ]
  if (action === 0) conds.push(sql`${mhRoll.startTime} > ${toHongKongTimestamp(now)}::timestamptz`)
  else if (action === 1) {
    conds.push(sql`${mhRoll.startTime} < ${toHongKongTimestamp(now)}::timestamptz`)
    conds.push(sql`${mhRoll.endTime} > ${toHongKongTimestamp(now)}::timestamptz`)
  }
  else if (action === 2) conds.push(sql`${mhRoll.endTime} < ${toHongKongTimestamp(now)}::timestamptz`)

  const kw = keyword.trim()
  if (kw) {
    conds.push(or(
      like(mhRoll.title, `%${kw}%`),
      like(mhUser.nickname, `%${kw}%`),
    )!)
  }

  const whereClause = and(...conds)
  const [totalRow] = await db
    .select({ c: count() })
    .from(mhRoll)
    .leftJoin(mhUser, eq(mhUser.uid, mhRoll.uid))
    .where(whereClause)

  const rows = await db
    .select({
      roll_id: mhRoll.rollId,
      uid: mhRoll.uid,
      title: mhRoll.title,
      cover_pic: mhRoll.coverPic,
      start_time: mhRoll.startTime,
      end_time: mhRoll.endTime,
      attr_type: mhRoll.attrType,
      is_official: mhRoll.isOfficial,
      nickname: mhUser.nickname,
    })
    .from(mhRoll)
    .leftJoin(mhUser, eq(mhUser.uid, mhRoll.uid))
    .where(whereClause)
    .orderBy(desc(mhRoll.isOfficial), desc(mhRoll.createTime))
    .limit(pageSize)
    .offset(pageSize * (page - 1))

  const domain = await getSourceDomainName()
  const list = []
  for (const val of rows) {
    const prizeRows = await db
      .select({
        goods_id: mhGoods.goodsId,
        name: mhGoods.name,
        cover_pic: mhGoods.coverPic,
      })
      .from(mhRollPrize)
      .leftJoin(mhGoods, eq(mhGoods.goodsId, mhRollPrize.attrValue))
      .where(and(eq(mhRollPrize.rollId, val.roll_id), eq(mhRollPrize.attrType, PRIZE_ATTR_GOODS)))
      .orderBy(desc(mhGoods.recoveryPrice))

    const [prizeNumRow] = await db
      .select({ n: sum(mhRollPrize.num) })
      .from(mhRollPrize)
      .where(eq(mhRollPrize.rollId, val.roll_id))

    let isJoin = 0
    if (uid > 0) {
      const [joined] = await db
        .select({ id: mhJoinRoll.joinRollId })
        .from(mhJoinRoll)
        .where(and(eq(mhJoinRoll.uid, uid), eq(mhJoinRoll.rollId, val.roll_id)))
        .limit(1)
      isJoin = joined ? 1 : 0
    }

    list.push({
      roll_id: val.roll_id,
      uid: val.uid,
      title: val.title,
      cover_pic: getFullPath(val.cover_pic, domain),
      start_time: formatHongKongTime(val.start_time),
      end_time: formatHongKongTime(val.end_time),
      attr_type: val.attr_type,
      is_official: val.is_official,
      nickname: val.nickname ?? '',
      // 与旧列表前端 `action === '1'` 字符串比较对齐（query 入参常为字符串）
      action: String(action),
      prize_num: String(Number(prizeNumRow?.n ?? 0)),
      is_join: isJoin,
      top_list: prizeRows.map(item => ({
        goods_id: item.goods_id ?? 0,
        name: item.name ?? '',
        cover_pic: getFullPath(item.cover_pic, domain),
      })),
    })
  }

  return { total: Number(totalRow?.c ?? 0), list }
}

// GET createRecord：1:1 迁移自 RollController::createRecord + RollModel::getCreateRecord
export async function getCreateRecord(uid: number, page: number, pageSize: number) {
  const [totalRow] = await db
    .select({ c: count() })
    .from(mhRoll)
    .where(eq(mhRoll.uid, uid))

  const rows = await db
    .select({
      roll_id: mhRoll.rollId,
      title: mhRoll.title,
      start_time: mhRoll.startTime,
      end_time: mhRoll.endTime,
      attr_type: mhRoll.attrType,
      attr_value: mhRoll.attrValue,
      is_open: mhRoll.isOpen,
      is_release: mhRoll.isRelease,
      is_reject: mhRoll.isReject,
      create_time: mhRoll.createTime,
    })
    .from(mhRoll)
    .where(eq(mhRoll.uid, uid))
    .orderBy(desc(mhRoll.createTime))
    .limit(pageSize)
    .offset(pageSize * (page - 1))

  const now = getHongKongNow()
  const list = rows.map((item) => {
    let action = 0
    if (item.start_time && item.start_time > now) action = 0
    else if (item.start_time && item.end_time && item.start_time < now && item.end_time > now) action = 1
    else if (item.end_time && item.end_time < now) action = 2
    return {
      roll_id: item.roll_id,
      title: item.title,
      start_time: formatHongKongTime(item.start_time),
      end_time: formatHongKongTime(item.end_time),
      attr_type: item.attr_type,
      attr_value: item.attr_value,
      is_open: item.is_open,
      is_release: item.is_release,
      is_reject: item.is_reject,
      create_time: formatHongKongTime(item.create_time),
      action,
    }
  })

  return { page, page_size: pageSize, total: Number(totalRow?.c ?? 0), list }
}

export class RollCreateError extends Error {
  constructor(message: string) {
    super(message)
  }
}

export type CreateRollInput = {
  title: string
  start_time: string
  end_time: string
  attr_type: number
  attr_value: string
  desc: string
  order_prize: string
}

// POST create：1:1 迁移自 RollController::create
export async function createRoll(
  uid: number,
  userIdentity: number,
  vipLevel: number,
  avatar: string,
  input: CreateRollInput,
) {
  const isShowOpenRoll = Number(await getConfigValue('is_show_open_roll', '0'))
  if (!isShowOpenRoll) throw new RollCreateError('系統繁忙，請稍後重試。800000')

  const isOpenRoll = userIdentity > 0
    ? Number(await getConfigValue('is_open_roll', '0'))
    : Number(await getConfigValue('is_common_open_roll', '0'))
  if (!isOpenRoll) throw new RollCreateError('系統繁忙，請稍後重試。800001')

  const rollVisibleLevel = Number(await getConfigValue('roll_visible_level', '0'))
  if (userIdentity === 0 && rollVisibleLevel > vipLevel) {
    throw new RollCreateError('系統繁忙，請稍後重試。800002')
  }

  const startTime = parseHongKongDatetimeLocal(input.start_time)
  const endTime = parseHongKongDatetimeLocal(input.end_time)
  if (!startTime || !endTime) throw new RollCreateError('開始時間應小於結束時間')
  if (startTime >= endTime) throw new RollCreateError('開始時間應小於結束時間')

  if (input.attr_type === ATTR_TYPE_PASSWORD && !validateRollPassword(input.attr_value)) {
    throw new RollCreateError('密碼格式有誤')
  }

  const redis = getRedis()
  const lockKey = buildRedisKey(`user:submit:limit:${uid}`)
  const lockRet = await redis.incr(lockKey)
  if (lockRet === 1) await redis.expire(lockKey, 5)
  else throw new RollCreateError('操作頻繁，請稍後重試')

  try {
    const now = getHongKongNow()
    let totalRecovery = 0
    let dailyLimitMoney = 0

    if (userIdentity > 0) {
      const [limitRow] = await db
        .select({ daily_limit_money: mhRollLimit.dailyLimitMoney })
        .from(mhRollLimit)
        .where(eq(mhRollLimit.uid, uid))
        .limit(1)
      if (limitRow?.daily_limit_money) {
        dailyLimitMoney = Number(limitRow.daily_limit_money)
      }
      else {
        dailyLimitMoney = yuanToFen(await getConfigValue('user_quota', '0'))
      }

      const day = getHongKongDateString(now)
      const dayStart = parseHongKongDatetimeLocal(`${day} 00:00:00`)!
      const dayEnd = parseHongKongDatetimeLocal(`${day} 23:59:59`)!
      const [usedRow] = await db
        .select({
          total_recovery: sql<number>`coalesce(sum(${mhGoods.recoveryPrice} * ${mhRollPrize.num}), 0)`.mapWith(Number),
        })
        .from(mhRoll)
        .leftJoin(mhRollPrize, eq(mhRollPrize.rollId, mhRoll.rollId))
        .leftJoin(mhGoods, eq(mhGoods.goodsId, mhRollPrize.attrValue))
        .where(and(
          eq(mhRoll.uid, uid),
          eq(mhRoll.status, ROLL_STATUS_NORMAL),
          eq(mhRollPrize.attrType, PRIZE_ATTR_GOODS),
          ne(mhRoll.isReject, ROLL_IS_REJECT_YES),
          dbTimestampGte(mhRoll.createTime, dayStart),
          dbTimestampLte(mhRoll.createTime, dayEnd),
        ))
      totalRecovery = Number(usedRow?.total_recovery ?? 0)
    }

    let goodsList: { goods_id: number, num: number }[]
    try {
      goodsList = JSON.parse(input.order_prize) as { goods_id: number, num: number }[]
    }
    catch {
      throw new RollCreateError('發貨商品有誤')
    }
    if (!Array.isArray(goodsList) || goodsList.length === 0) {
      throw new RollCreateError('發貨商品有誤')
    }

    for (const goodsItem of goodsList) {
      goodsItem.goods_id = Number(goodsItem.goods_id)
      goodsItem.num = Number(goodsItem.num)
      if (!Number.isInteger(goodsItem.goods_id) || goodsItem.goods_id <= 0) {
        throw new RollCreateError('發貨商品有誤')
      }
      if (!Number.isInteger(goodsItem.num) || goodsItem.num <= 0) {
        throw new RollCreateError('發貨數量有誤')
      }
      const [goodsData] = await db
        .select({
          name: mhGoods.name,
          cover_pic: mhGoods.coverPic,
          recovery_price: mhGoods.recoveryPrice,
        })
        .from(mhGoods)
        .where(eq(mhGoods.goodsId, goodsItem.goods_id))
        .limit(1)
      if (!goodsData) throw new RollCreateError('商品未找到')
      if (Number(goodsData.recovery_price) < 1) throw new RollCreateError('商品回收價過低')
      totalRecovery += Number(goodsData.recovery_price) * goodsItem.num
    }

    if (dailyLimitMoney > 0 && totalRecovery > dailyLimitMoney) {
      throw new RollCreateError('創建頻繁，稍後再試')
    }

    let isReject: number
    let isRelease: number
    if (userIdentity > 0) {
      const rule = Number(await getConfigValue('roll_no_common_examine_rule', '0'))
      isReject = rule > 0 ? ROLL_IS_REJECT_PASS : ROLL_IS_REJECT_AUDIT
      isRelease = rule > 0 ? ROLL_IS_RELEASE_SHOW : ROLL_IS_RELEASE_HIDE
    }
    else {
      const rule = Number(await getConfigValue('roll_common_examine_rule', '0'))
      isReject = rule > 0 ? ROLL_IS_REJECT_PASS : ROLL_IS_REJECT_AUDIT
      isRelease = rule > 0 ? ROLL_IS_RELEASE_SHOW : ROLL_IS_RELEASE_HIDE
    }

    try {
      await db.transaction(async (tx) => {
        const [roll] = await tx
          .insert(mhRoll)
          .values({
            uid,
            title: input.title,
            coverPic: avatar,
            startTime,
            endTime,
            attrType: input.attr_type,
            attrValue: input.attr_value,
            introduce: input.desc,
            isRelease,
            isReject,
            createTime: now,
            updateTime: now,
          })
          .returning({ rollId: mhRoll.rollId })
        if (!roll) throw new Error('roll_create_fail')

        for (const val of goodsList) {
          const bagRows = await tx
            .select({ id: mhPrizeBag.prizeBagId })
            .from(mhPrizeBag)
            .where(and(
              eq(mhPrizeBag.uid, uid),
              eq(mhPrizeBag.goodsId, val.goods_id),
              inArray(mhPrizeBag.actionStatus, [BAG_ACTION_NORMAL, BAG_ACTION_GOODSBOX]),
            ))
            .limit(val.num)
            .for('update')

          if (bagRows.length !== val.num) throw new Error('goods_num_lack')

          const updated = await tx
            .update(mhPrizeBag)
            .set({ actionStatus: BAG_ACTION_ROLL, actionTime: now })
            .where(inArray(mhPrizeBag.prizeBagId, bagRows.map(r => r.id)))
            .returning({ id: mhPrizeBag.prizeBagId })
          if (updated.length !== val.num) throw new Error('goods_num_lack')

          await tx.insert(mhRollPrize).values({
            rollId: roll.rollId,
            attrType: PRIZE_ATTR_GOODS,
            attrValue: val.goods_id,
            num: val.num,
          })
        }
      })
    }
    catch {
      // 对齐旧 catch：事务内异常统一泛化，不回传具体文案
      throw new RollCreateError('系統繁忙,請稍後重試')
    }

    return null
  }
  finally {
    await redis.del(lockKey)
  }
}
