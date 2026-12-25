import { sql } from 'drizzle-orm'
import { db } from '@/db'

const GOODS_TYPE_BOX = 4
const SOURCE_PLATFORM = 7

function num(v: unknown): number {
  return Number(v ?? 0)
}

function toTs(dateStr: string): string {
  const s = dateStr.trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 00:00:00+08:00`
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) return `${s.replace('T', ' ')}+08:00`
  return s
}

type OpenGoodsRow = {
  goods_id: number
  name: string
  cover_pic: string
  price: number
  cost_price: number
  recovery_price: number
  goods_type: number
}

async function getGoodsBoxOpenGoodsByBagIds(prizeBagIds: number[], goodsBoxId: number): Promise<OpenGoodsRow[]> {
  if (prizeBagIds.length === 0) return []
  const idList = sql.join(prizeBagIds.map(id => sql`${id}`), sql`, `)
  const rows = await db.execute(sql`
    SELECT g.goods_id, g.name, g.cover_pic, g.price, g.cost_price, g.recovery_price, g.goods_type
    FROM mh_user_open_goods_box_records AS uogb
    LEFT JOIN mh_goods AS g ON g.goods_id = uogb.goods_id
    WHERE uogb.prize_bag_id IN (${idList})
      AND uogb.goods_box_id = ${goodsBoxId}
  `)
  return (rows.rows as Array<Record<string, unknown>>).map(r => ({
    goods_id: num(r.goods_id),
    name: String(r.name ?? ''),
    cover_pic: String(r.cover_pic ?? ''),
    price: num(r.price),
    cost_price: num(r.cost_price),
    recovery_price: num(r.recovery_price),
    goods_type: num(r.goods_type),
  }))
}

// 对齐 GoodsController::getGiveGoods（赠品统计「查看」）
async function getGiveGoods(
  goodsBoxId: number,
  uid: number,
  startDate: string,
  endDate: string,
  adminId: number,
  numLimit: number,
  createTime: string,
): Promise<OpenGoodsRow[] | null> {
  const parts = [sql`uid = ${uid}`, sql`goods_id = ${goodsBoxId}`]
  if (startDate) parts.push(sql`create_time >= ${toTs(startDate)}::timestamptz`)
  if (endDate) parts.push(sql`create_time <= ${toTs(endDate)}::timestamptz`)
  if (adminId) parts.push(sql`admin_id = ${adminId}`)
  if (createTime) parts.push(sql`create_time = ${toTs(createTime)}::timestamptz`)

  const rows = await db.execute(sql`
    SELECT prize_bag_id
    FROM mh_sys_goods_give_log
    WHERE ${sql.join(parts, sql` AND `)}
    LIMIT ${numLimit > 0 ? numLimit : 10000}
  `)
  const prizeBagIds = (rows.rows as Array<{ prize_bag_id: number }>).map(r => num(r.prize_bag_id))
  if (prizeBagIds.length === 0) return null
  return getGoodsBoxOpenGoodsByBagIds(prizeBagIds, goodsBoxId)
}

// 对齐 getRecordsGoodsBoxOpenGoods；赠品页仅用 SOURCE_PLATFORM=7
export async function getRecordsGoodsBoxOpenGoods(params: {
  goodsId: number
  sourceId: number
  uid?: number
  startDate?: string
  endDate?: string
  adminId?: number
  num?: number
  createTime?: string
}): Promise<{ ok: true, data: OpenGoodsRow[] | null } | { ok: false, msg: string }> {
  const goodsRows = await db.execute(sql`
    SELECT goods_id FROM mh_goods
    WHERE goods_id = ${params.goodsId} AND goods_type = ${GOODS_TYPE_BOX}
    LIMIT 1
  `)
  const goods =  (goodsRows.rows[0])  as { goods_id?: number } | undefined
  if (!goods?.goods_id) return { ok: false, msg: '数据不存在' }

  if (params.sourceId === SOURCE_PLATFORM) {
    if (!params.uid || !params.num) return { ok: false, msg: '参数错误' }
    const data = await getGiveGoods(
      params.goodsId,
      params.uid,
      params.startDate || '',
      params.endDate || '',
      params.adminId || 0,
      params.num,
      params.createTime || '',
    )
    return { ok: true, data }
  }

  return { ok: false, msg: '参数错误' }
}
