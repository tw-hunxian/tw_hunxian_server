import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoods, mhMessage, mhPrizeBag, mhSysGoodsGiveLog, mhUser } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { setUserProfit } from '@/lib/client/limited-side-effects'
import { ACTION_STATUS_GOODSBOX, ACTION_STATUS_LOCK } from '@/lib/client/prize-bag'
import { GoodsMutateError } from '@/lib/admin/goods-mutate'

const GOODS_TYPE_BOX = 4
const STATUS_NORMAL = 0
const SOURCE_PLATFORM = 7 // PrizeBagModel::SOURCE_PLATFORM
const IS_RELEASE_SHOW = 1

export type GiftGoodsInput = {
  goodsId: number
  uid: number
  giftNum: number
  remark: string
  adminId: number
}

// 对齐 isTimeInRange('00:00:00','00:10:00')：东八区墙钟
function isTimeInRange(): boolean {
  const now = getHongKongNow()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  const h = get('hour') === '24' ? '00' : get('hour')
  const his = `${h}:${get('minute')}:${get('second')}`
  return his >= '00:00:00' && his <= '00:10:00'
}

// 对齐 GoodsController::giftGoods + GoodsService::addGiftGoods
// mh_approve_record 未迁：审批未迁时直送
export async function giftGoods(input: GiftGoodsInput): Promise<void> {
  if (!Number.isInteger(input.goodsId) || input.goodsId < 1) {
    throw new GoodsMutateError('商品ID不能为空')
  }
  if (!Number.isInteger(input.uid) || input.uid < 1) {
    throw new GoodsMutateError('用户ID不能为空')
  }
  if (!Number.isInteger(input.giftNum) || input.giftNum < 1 || input.giftNum > 10) {
    throw new GoodsMutateError('赠送数量有误')
  }

  if (isTimeInRange()) {
    throw new GoodsMutateError('00:00:00至00:10:00不能进行该操作')
  }

  const [user] = await db.select({ uid: mhUser.uid }).from(mhUser).where(eq(mhUser.uid, input.uid)).limit(1)
  if (!user) throw new GoodsMutateError('数据不存在')

  const [goodData] = await db
    .select()
    .from(mhGoods)
    .where(and(eq(mhGoods.goodsId, input.goodsId), eq(mhGoods.status, STATUS_NORMAL)))
    .limit(1)
  if (!goodData) throw new GoodsMutateError('数据不存在')

  // 审批未迁时直送（mh_approve_record / mh_approve_rule 无 schema）
  await addGiftGoods(input.uid, goodData, input.giftNum, input.adminId, input.remark)
}

async function addGiftGoods(
  uid: number,
  goodData: typeof mhGoods.$inferSelect,
  giftNum: number,
  adminId: number,
  remark: string,
): Promise<void> {
  const now = getHongKongNow()
  const actionStatus =
    goodData.goodsType === GOODS_TYPE_BOX ? ACTION_STATUS_GOODSBOX : ACTION_STATUS_LOCK

  try {
    await db.transaction(async (tx) => {
      const logData: {
        uid: number
        goodsId: number
        prizeBagId: number
        adminId: number
        remark: string
        createTime: Date
      }[] = []

      for (let i = 0; i < giftNum; i++) {
        const [bag] = await tx
          .insert(mhPrizeBag)
          .values({
            uid,
            goodsId: goodData.goodsId,
            price: Number(goodData.price),
            costPrice: Number(goodData.costPrice),
            recoveryPrice: Number(goodData.recoveryPrice),
            sourceId: SOURCE_PLATFORM,
            actionStatus,
            createTime: now,
          })
          .returning({ prizeBagId: mhPrizeBag.prizeBagId })

        if (!bag) throw new GoodsMutateError('赠送商品失败')
        logData.push({
          uid,
          goodsId: goodData.goodsId,
          prizeBagId: bag.prizeBagId,
          adminId,
          remark,
          createTime: now,
        })
      }

      if (!logData.length) throw new GoodsMutateError('赠品日志记录失败')
      await tx.insert(mhSysGoodsGiveLog).values(logData)

      // C 端站内信用台湾繁体（对齐 backMessage.send_goods_*）
      await tx.insert(mhMessage).values({
        title: '系統贈送了您商品',
        content: `${goodData.name} * ${giftNum}`,
        isRelease: IS_RELEASE_SHOW,
        toUid: uid,
        isAll: 0,
        createTime: now,
      })

      // 旧 PHP `$goodData->type`（非 goods_type）恒假，心愿点亮实际不跑；此处保持一致
      // socket rewardPop 未迁，跳过推送

      await setUserProfit(tx, uid, Number(goodData.costPrice) * giftNum)
    })
  } catch (e) {
    if (e instanceof GoodsMutateError) throw e
    console.error('[giftGoods]', e)
    throw new GoodsMutateError('赠送失败')
  }
}
