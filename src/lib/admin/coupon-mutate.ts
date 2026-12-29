import { and, eq, gt, inArray, or, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhCasing,
  mhCoupon,
  mhCouponRedemptionCode,
  mhExhibitionReward,
  mhGoldenkey,
  mhInviteCodeCoupons,
  mhKing,
  mhLimited,
  mhMonopolyGridConfig,
  mhPointsMall,
  mhRoll,
  mhRollPrize,
  mhSeason,
  mhSeasonReward,
  mhStages,
  mhTask,
  mhTaskReward,
  mhTouch,
  mhUserCoupons,
  mhVipDailyReward,
  mhWishExhibitionReward,
} from '@/db/schema'
import { yuanToFen } from '@/lib/client/format'
import { generateRandomCode } from '@/lib/client/user'
import { getHongKongNow, toHongKongTimestamp } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'
import { STATUS_CLOSE, STATUS_NORMAL as ROLL_STATUS_NORMAL } from '@/lib/admin/roll-shared'

const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const USER_COUPON_UNUSED = 0
const TYPE_COUPON = 1 // PointsMallModel::TYPE_COUPON
const ATTR_TYPE_COUPON = 2 // RollPrizeModel
const REWARD_TYPE_COUPONS_TASK = 2
const REWARD_TYPE_COUPONS_VIP = 2
const REWARD_TYPE_COUPONS_EXHIBITION = 2
const REWARD_TYPE_COUPONS_WISH = 2
const REWARD_TYPE_COUPONS_MONOPOLY = 6
const BOX_TYPE_BOUNDLESS = 1
const BOX_TYPE_STAGES = 5
const REWARD_TYPE_COUPON_BOX = 4

export class CouponAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CouponAdminError'
  }
}

function parseIdArray(raw: string | null | undefined): number[] {
  if (!raw) return []
  try {
    const arr = JSON.parse(raw) as unknown
    if (!Array.isArray(arr)) return []
    return arr.map((v) => Number(v)).filter((n) => Number.isFinite(n))
  } catch {
    return []
  }
}

function encodeIdArray(arr: unknown): string {
  if (!Array.isArray(arr)) return '[]'
  return JSON.stringify(arr.map((v) => Number(v)).filter((n) => Number.isFinite(n)))
}

async function generatedRedemptionCode(): Promise<string> {
  while (true) {
    const code = generateRandomCode(8)
    const [exists] = await db
      .select({ id: mhCouponRedemptionCode.couponRedemptionCodeId })
      .from(mhCouponRedemptionCode)
      .where(eq(mhCouponRedemptionCode.redemptionCode, code))
      .limit(1)
    if (!exists) return code
  }
}

// 对齐 CouponService::detailHandle
export async function getCouponDetail(couponId: number) {
  const [coupon] = await db.select().from(mhCoupon).where(eq(mhCoupon.couponId, couponId)).limit(1)
  if (!coupon) return null

  const banBoundlessIds = parseIdArray(coupon.banBoundlessIds)
  const banLimitedIds = parseIdArray(coupon.banLimitedIds)
  const banStagesIds = parseIdArray(coupon.banStagesIds)
  const banCasingIds = parseIdArray(coupon.banCasingIds)
  const banGoldenkeyIds = parseIdArray(coupon.banGoldenkeyIds)
  const banKingIds = parseIdArray(coupon.banKingIds)
  const banTouchIds = parseIdArray(coupon.banTouchIds)

  const [
    banBoundless,
    banLimited,
    banStages,
    banCasing,
    banGoldenkey,
    banKing,
    banTouch,
  ] = await Promise.all([
    banBoundlessIds.length
      ? db
          .select({ boundless_id: mhBoundless.boundlessId, name: mhBoundless.name, cover_pic: mhBoundless.coverPic })
          .from(mhBoundless)
          .where(inArray(mhBoundless.boundlessId, banBoundlessIds))
      : Promise.resolve([]),
    banLimitedIds.length
      ? db
          .select({ limited_id: mhLimited.limitedId, name: mhLimited.name, cover_pic: mhLimited.coverPic })
          .from(mhLimited)
          .where(inArray(mhLimited.limitedId, banLimitedIds))
      : Promise.resolve([]),
    banStagesIds.length
      ? db
          .select({ stages_id: mhStages.stagesId, name: mhStages.name, cover_pic: mhStages.coverPic })
          .from(mhStages)
          .where(inArray(mhStages.stagesId, banStagesIds))
      : Promise.resolve([]),
    banCasingIds.length
      ? db
          .select({ casing_id: mhCasing.casingId, name: mhCasing.name, cover_pic: mhCasing.coverPic })
          .from(mhCasing)
          .where(inArray(mhCasing.casingId, banCasingIds))
      : Promise.resolve([]),
    banGoldenkeyIds.length
      ? db
          .select({ goldenkey_id: mhGoldenkey.goldenkeyId, name: mhGoldenkey.name, cover_pic: mhGoldenkey.coverPic })
          .from(mhGoldenkey)
          .where(inArray(mhGoldenkey.goldenkeyId, banGoldenkeyIds))
      : Promise.resolve([]),
    banKingIds.length
      ? db
          .select({ king_id: mhKing.kingId, name: mhKing.name, cover_pic: mhKing.coverPic })
          .from(mhKing)
          .where(inArray(mhKing.kingId, banKingIds))
      : Promise.resolve([]),
    banTouchIds.length
      ? db
          .select({ touch_id: mhTouch.touchId, name: mhTouch.name, cover_pic: mhTouch.coverPic })
          .from(mhTouch)
          .where(inArray(mhTouch.touchId, banTouchIds))
      : Promise.resolve([]),
  ])

  return {
    coupon_id: coupon.couponId,
    name: coupon.name,
    attr_type: coupon.attrType,
    attr_value: coupon.attrValue,
    min_price: coupon.minPrice,
    expire_type: coupon.expireType,
    expire_day: coupon.expireDay,
    usable_mode: coupon.usableMode,
    ban_boundless_ids: coupon.banBoundlessIds,
    ban_limited_ids: coupon.banLimitedIds,
    ban_stages_ids: coupon.banStagesIds,
    ban_casing_ids: coupon.banCasingIds,
    ban_goldenkey_ids: coupon.banGoldenkeyIds,
    ban_king_ids: coupon.banKingIds,
    ban_touch_ids: coupon.banTouchIds,
    introduce: coupon.introduce,
    weigh: coupon.weigh,
    status: coupon.status,
    create_time: coupon.createTime ? formatTs(coupon.createTime) : null,
    update_time: coupon.updateTime ? formatTs(coupon.updateTime) : null,
    ban_boundless: banBoundless,
    ban_limited: banLimited,
    ban_stages: banStages,
    ban_casing: banCasing,
    ban_goldenkey: banGoldenkey,
    ban_king: banKing,
    ban_touch: banTouch,
  }
}

export type CouponWriteInput = {
  name: string
  attr_type: number
  attr_value: number
  min_price: number | string
  expire_type: number
  expire_day: number
  weigh: number
  desc?: string
  usable_mode: number
  ban_boundless_ids?: unknown
  ban_limited_ids?: unknown
  ban_stages_ids?: unknown
  ban_casing_ids?: unknown
  ban_goldenkey_ids?: unknown
  ban_king_ids?: unknown
  ban_touch_ids?: unknown
}

// 对齐 CouponController::add
export async function addCoupon(input: CouponWriteInput): Promise<void> {
  const now = getHongKongNow()
  const attrValue = input.attr_type === 1 ? yuanToFen(input.attr_value) : Number(input.attr_value)
  try {
    await db.transaction(async (tx) => {
      const [model] = await tx
        .insert(mhCoupon)
        .values({
          name: input.name,
          attrType: input.attr_type,
          attrValue,
          minPrice: yuanToFen(input.min_price),
          expireType: input.expire_type,
          expireDay: input.expire_day,
          weigh: input.weigh,
          introduce: input.desc ?? '',
          usableMode: input.usable_mode,
          banBoundlessIds: encodeIdArray(input.ban_boundless_ids ?? []),
          banLimitedIds: encodeIdArray(input.ban_limited_ids ?? []),
          banStagesIds: encodeIdArray(input.ban_stages_ids ?? []),
          banCasingIds: encodeIdArray(input.ban_casing_ids ?? []),
          banGoldenkeyIds: encodeIdArray(input.ban_goldenkey_ids ?? []),
          banKingIds: encodeIdArray(input.ban_king_ids ?? []),
          banTouchIds: encodeIdArray(input.ban_touch_ids ?? []),
          createTime: now,
        })
        .returning({ couponId: mhCoupon.couponId })
      if (!model) throw new CouponAdminError('失败')

      const redemptionCode = await generatedRedemptionCode()
      const [codeRow] = await tx
        .insert(mhCouponRedemptionCode)
        .values({
          couponId: model.couponId,
          redemptionCode,
          createTime: now,
        })
        .returning({ id: mhCouponRedemptionCode.couponRedemptionCodeId })
      if (!codeRow) throw new CouponAdminError('失败')
    })
  } catch (e) {
    if (e instanceof CouponAdminError) throw e
    console.error('[addCoupon]', e)
    throw new CouponAdminError('失败')
  }
}

// 对齐 CouponController::edit（不重生兑换码）
export async function editCoupon(input: CouponWriteInput & { coupon_id: number }): Promise<void> {
  const [couponModel] = await db
    .select({ couponId: mhCoupon.couponId })
    .from(mhCoupon)
    .where(eq(mhCoupon.couponId, input.coupon_id))
    .limit(1)
  if (!couponModel) throw new CouponAdminError('数据不存在')

  const now = getHongKongNow()
  const attrValue = input.attr_type === 1 ? yuanToFen(input.attr_value) : Number(input.attr_value)
  const [saved] = await db
    .update(mhCoupon)
    .set({
      name: input.name,
      attrType: input.attr_type,
      attrValue,
      minPrice: yuanToFen(input.min_price),
      expireType: input.expire_type,
      expireDay: input.expire_day,
      weigh: input.weigh,
      introduce: input.desc ?? '',
      usableMode: input.usable_mode,
      banBoundlessIds: encodeIdArray(input.ban_boundless_ids ?? []),
      banLimitedIds: encodeIdArray(input.ban_limited_ids ?? []),
      banStagesIds: encodeIdArray(input.ban_stages_ids ?? []),
      banCasingIds: encodeIdArray(input.ban_casing_ids ?? []),
      banGoldenkeyIds: encodeIdArray(input.ban_goldenkey_ids ?? []),
      banKingIds: encodeIdArray(input.ban_king_ids ?? []),
      banTouchIds: encodeIdArray(input.ban_touch_ids ?? []),
      updateTime: now,
    })
    .where(eq(mhCoupon.couponId, input.coupon_id))
    .returning({ couponId: mhCoupon.couponId })
  if (!saved) throw new CouponAdminError('失败')
}

// 对齐 CouponController::checkCouponUseStatus（后台 fail 用简体）
async function checkCouponUseStatus(couponId: number, nowDate: string): Promise<string | true> {
  const nowTime = Math.floor(Date.now() / 1000)

  const [unused] = await db
    .select({ id: mhUserCoupons.userCouponId })
    .from(mhUserCoupons)
    .where(
      and(
        eq(mhUserCoupons.couponId, couponId),
        eq(mhUserCoupons.status, USER_COUPON_UNUSED),
        or(gt(mhUserCoupons.expireTime, nowTime), eq(mhUserCoupons.expireTime, 0)),
      ),
    )
    .limit(1)
  if (unused) return '用户已获得该优惠券，不能删除'

  const [mall] = await db
    .select({ id: mhPointsMall.pointsMallId })
    .from(mhPointsMall)
    .where(
      and(
        eq(mhPointsMall.goodsId, couponId),
        eq(mhPointsMall.type, TYPE_COUPON),
        eq(mhPointsMall.status, STATUS_NORMAL),
      ),
    )
    .limit(1)
  if (mall) return '积分商城已使用该优惠券，不能删除'

  const [invite] = await db
    .select({ id: mhInviteCodeCoupons.inviteCodeCouponsId })
    .from(mhInviteCodeCoupons)
    .where(eq(mhInviteCodeCoupons.couponId, couponId))
    .limit(1)
  if (invite) return '用户福利已使用该优惠券，不能删除'

  const [roll] = await db
    .select({ id: mhRollPrize.rollPrizeId })
    .from(mhRollPrize)
    .leftJoin(mhRoll, eq(mhRoll.rollId, mhRollPrize.rollId))
    .where(
      and(
        eq(mhRollPrize.attrType, ATTR_TYPE_COUPON),
        eq(mhRollPrize.attrValue, couponId),
        eq(mhRoll.isOpen, STATUS_CLOSE),
        eq(mhRoll.status, ROLL_STATUS_NORMAL),
      ),
    )
    .limit(1)
  if (roll) return 'Roll房已使用该优惠券，不能删除'

  // mh_share_coupon_limit 无 schema，raw sql
  const shareRows = await db.execute(sql`
    SELECT 1 FROM mh_share_coupon_limit
    WHERE coupon_id = ${couponId} AND status = ${STATUS_NORMAL}
    LIMIT 1
  `)
  if (shareRows.rows.length > 0) return '分享活动已使用该优惠券，不能删除'

  // 无限赏盲盒活动绑定
  const boundlessRows = await db.execute(sql`
    SELECT b.name, b.boundless_id
    FROM mh_box_activity_reward AS bar
    LEFT JOIN mh_box_activity_bind AS bad ON bad.box_activity_id = bar.box_activity_id
    LEFT JOIN mh_box_activity AS ba ON ba.box_activity_id = bad.box_activity_id
    LEFT JOIN mh_boundless AS b ON b.boundless_id = bad.master_id
    WHERE bar.status = ${STATUS_NORMAL}
      AND ba.status = ${STATUS_NORMAL}
      AND b.status = ${STATUS_NORMAL}
      AND ba.box_type = ${BOX_TYPE_BOUNDLESS}
      AND ba.reward_type = ${REWARD_TYPE_COUPON_BOX}
      AND bar.reward_value = ${couponId}
    LIMIT 1
  `)
  if (boundlessRows.rows.length > 0) {
    const b = boundlessRows.rows[0] as { name: string, boundless_id: number }
    return `无限赏ID: ${b.boundless_id}【${b.name}】已使用该优惠券，不能删除`
  }

  const stagesRows = await db.execute(sql`
    SELECT s.name, s.stages_id
    FROM mh_box_activity_reward AS bar
    LEFT JOIN mh_box_activity_bind AS bad ON bad.box_activity_id = bar.box_activity_id
    LEFT JOIN mh_box_activity AS ba ON ba.box_activity_id = bad.box_activity_id
    LEFT JOIN mh_stages AS s ON s.stages_id = bad.master_id
    WHERE bar.status = ${STATUS_NORMAL}
      AND ba.status = ${STATUS_NORMAL}
      AND s.status = ${STATUS_NORMAL}
      AND ba.box_type = ${BOX_TYPE_STAGES}
      AND ba.reward_type = ${REWARD_TYPE_COUPON_BOX}
      AND bar.reward_value = ${couponId}
    LIMIT 1
  `)
  if (stagesRows.rows.length > 0) {
    const s = stagesRows.rows[0] as { name: string, stages_id: number }
    return `闯关赏ID: ${s.stages_id}【${s.name}】已使用该优惠券，不能删除`
  }

  const [task] = await db
    .select({ taskId: mhTask.taskId, name: mhTask.name })
    .from(mhTaskReward)
    .leftJoin(mhTask, eq(mhTask.taskId, mhTaskReward.taskId))
    .where(
      and(
        eq(mhTaskReward.rewardType, REWARD_TYPE_COUPONS_TASK),
        eq(mhTaskReward.rewardValue, couponId),
        eq(mhTaskReward.status, STATUS_NORMAL),
        eq(mhTask.status, STATUS_NORMAL),
      ),
    )
    .limit(1)
  if (task) return `任务ID: ${task.taskId}【${task.name}】已使用该优惠券，不能删除`

  const [vipDaily] = await db
    .select({ vipLevel: mhVipDailyReward.vipLevel })
    .from(mhVipDailyReward)
    .where(
      and(
        eq(mhVipDailyReward.rewardType, REWARD_TYPE_COUPONS_VIP),
        eq(mhVipDailyReward.rewardValue, couponId),
        eq(mhVipDailyReward.status, STATUS_NORMAL),
      ),
    )
    .limit(1)
  if (vipDaily) return `会员等级: ${vipDaily.vipLevel}已使用该优惠券，不能删除`

  const [monopoly] = await db
    .select({ monopolyId: mhMonopolyGridConfig.monopolyId })
    .from(mhMonopolyGridConfig)
    .where(
      and(
        eq(mhMonopolyGridConfig.type, REWARD_TYPE_COUPONS_MONOPOLY),
        eq(mhMonopolyGridConfig.value, couponId),
        eq(mhMonopolyGridConfig.status, STATUS_NORMAL),
      ),
    )
    .limit(1)
  if (monopoly) return `大富翁ID: ${monopoly.monopolyId}已使用该优惠券，不能删除`

  const [exhibition] = await db
    .select({ exhibitionId: mhExhibitionReward.exhibitionId })
    .from(mhExhibitionReward)
    .where(
      and(
        eq(mhExhibitionReward.rewardType, REWARD_TYPE_COUPONS_EXHIBITION),
        eq(mhExhibitionReward.rewardValue, couponId),
        eq(mhExhibitionReward.status, STATUS_NORMAL),
      ),
    )
    .limit(1)
  if (exhibition) return `展馆ID: ${exhibition.exhibitionId}已使用该优惠券，不能删除`

  const [wish] = await db
    .select({ wishExhibitionId: mhWishExhibitionReward.wishExhibitionId })
    .from(mhWishExhibitionReward)
    .where(
      and(
        eq(mhWishExhibitionReward.rewardType, REWARD_TYPE_COUPONS_WISH),
        eq(mhWishExhibitionReward.rewardValue, String(couponId)),
        eq(mhWishExhibitionReward.status, STATUS_NORMAL),
      ),
    )
    .limit(1)
  if (wish) return `心愿展馆ID: ${wish.wishExhibitionId}已使用该优惠券，不能删除`

  // PG 对齐 MySQL JSON_CONTAINS(coupon_data[*].coupon_id)
  const seasonRows = await db
    .select({ id: mhSeasonReward.seasonRewardId })
    .from(mhSeasonReward)
    .leftJoin(mhSeason, eq(mhSeason.seasonId, mhSeasonReward.seasonId))
    .where(
      and(
        eq(mhSeasonReward.status, STATUS_NORMAL),
        eq(mhSeason.status, STATUS_NORMAL),
        sql`${mhSeason.endTime} >= ${nowDate}::timestamptz`,
        sql`${mhSeasonReward.couponData} != ''`,
        sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements(${mhSeasonReward.couponData}::jsonb) AS e
          WHERE (e->>'coupon_id')::bigint = ${couponId}
        )`,
      ),
    )
    .limit(1)
  if (seasonRows.length > 0) return '赛季已使用该优惠券，不能删除'

  return true
}

// 对齐 CouponController::del
export async function delCoupon(couponId: number): Promise<void> {
  const [couponModel] = await db
    .select({ couponId: mhCoupon.couponId })
    .from(mhCoupon)
    .where(eq(mhCoupon.couponId, couponId))
    .limit(1)
  // PHP 未显式判空，后续 update 失败；此处仍允许继续走占用校验
  void couponModel

  const now = getHongKongNow()
  const nowDate = toHongKongTimestamp(now)
  const checkRes = await checkCouponUseStatus(couponId, nowDate)
  if (checkRes !== true) throw new CouponAdminError(checkRes)

  try {
    await db.transaction(async (tx) => {
      const [saved] = await tx
        .update(mhCoupon)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(eq(mhCoupon.couponId, couponId))
        .returning({ couponId: mhCoupon.couponId })
      if (!saved) throw new CouponAdminError('失败')

      // PHP：update 影响行数为 0 也当失败
      const codeRows = await tx
        .update(mhCouponRedemptionCode)
        .set({ status: STATUS_DELETE, updateTime: now })
        .where(
          and(
            eq(mhCouponRedemptionCode.couponId, couponId),
            eq(mhCouponRedemptionCode.status, STATUS_NORMAL),
          ),
        )
        .returning({ id: mhCouponRedemptionCode.couponRedemptionCodeId })
      if (!codeRows.length) throw new CouponAdminError('失败')
    })
  } catch (e) {
    if (e instanceof CouponAdminError) throw e
    console.error('[delCoupon]', e)
    throw new CouponAdminError('失败')
  }
}
