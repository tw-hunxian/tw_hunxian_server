import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoodsConversion, mhGoodsExpose } from '@/db/schema'

// 对齐 GoodsController::getGoodsConversion
export async function getGoodsConversion(goodsId: number) {
  if (!Number.isInteger(goodsId) || goodsId < 1) {
    return {
      click_num: 0,
      click_user_num: 0,
      recovery_rate: '0.00',
      pending_rate: '0.00',
      shipping_rate: '0.00',
    }
  }

  const [conv] = await db
    .select({
      recoveryRate: mhGoodsConversion.recoveryRate,
      pendingRate: mhGoodsConversion.pendingRate,
      shippingRate: mhGoodsConversion.shippingRate,
    })
    .from(mhGoodsConversion)
    .where(eq(mhGoodsConversion.goodsId, goodsId))
    .limit(1)

  const clickStats = await getClickStatsByGoodsId(goodsId)

  const fmt = (v: unknown) => {
    if (v == null || v === '') return '0.00'
    const n = Number(v)
    if (!Number.isFinite(n)) return '0.00'
    return n.toFixed(2)
  }

  return {
    click_num: clickStats.click_num,
    click_user_num: clickStats.click_user_num,
    recovery_rate: fmt(conv?.recoveryRate),
    pending_rate: fmt(conv?.pendingRate),
    shipping_rate: fmt(conv?.shippingRate),
  }
}

// 对齐 GoodsExposeModel::getClickStatsByGoodsId
async function getClickStatsByGoodsId(goodsId: number): Promise<{ click_num: number, click_user_num: number }> {
  if (goodsId <= 0) return { click_num: 0, click_user_num: 0 }

  const [row] = await db
    .select({
      clickNum: mhGoodsExpose.clickNum,
      uidList: mhGoodsExpose.uidList,
    })
    .from(mhGoodsExpose)
    .where(eq(mhGoodsExpose.goodsId, goodsId))
    .limit(1)

  if (!row) return { click_num: 0, click_user_num: 0 }

  let clickUserNum = 0
  try {
    const decoded = JSON.parse(String(row.uidList ?? '')) as unknown
    if (Array.isArray(decoded)) {
      for (const uid of decoded) {
        if (Number(uid) > 0) clickUserNum++
      }
    }
  } catch {
    // uid_list 非 JSON 时按 0
  }

  return {
    click_num: Number(row.clickNum ?? 0),
    click_user_num: clickUserNum,
  }
}
